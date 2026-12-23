package com.shootonce.procamera

import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer

/**
 * Draws the camera stream several times into one view on the GPU: the main
 * preview plus any number of crops (PiP, split, angle tiles). One camera output,
 * so the camera pipeline and recording are untouched by how many views are shown.
 *
 * Rects come from src/core/capture/monitor.ts: source normalised to the upright
 * frame, destination normalised to the view, both with a top-left origin.
 */
class PreviewRenderer(private val output: SurfaceTexture) : SurfaceTexture.OnFrameAvailableListener {
  data class Viewport(
    val sx: Float, val sy: Float, val sw: Float, val sh: Float,
    val dx: Float, val dy: Float, val dw: Float, val dh: Float,
  )

  private val thread = HandlerThread("ProPreviewGL").apply { start() }
  private val handler = Handler(thread.looper)

  private var display: EGLDisplay = EGL14.EGL_NO_DISPLAY
  private var context: EGLContext = EGL14.EGL_NO_CONTEXT
  private var surface: EGLSurface = EGL14.EGL_NO_SURFACE
  private var program = 0
  private var textureId = 0
  private var input: SurfaceTexture? = null
  private val stMatrix = FloatArray(16)
  private val positions = floatBuffer(floatArrayOf(-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f))
  private val texCoords = floatBuffer(FloatArray(8))
  private var released = false
  /** No drawing until the camera has delivered a frame (the transform is unset before). */
  private var hasFrame = false

  @Volatile private var viewWidth = 0
  @Volatile private var viewHeight = 0
  /** Width / height of the upright camera frame; used for the default full view. */
  @Volatile private var contentAspect = 9f / 16f
  @Volatile private var viewports: List<Viewport> = emptyList()

  /** Sets up GL on its own thread and hands back the texture the camera should draw into. */
  fun start(width: Int, height: Int, onInput: (SurfaceTexture) -> Unit, onError: (String) -> Unit) {
    viewWidth = width
    viewHeight = height
    handler.post {
      try {
        setUpEgl()
        program = buildProgram()
        textureId = createExternalTexture()
        val st = SurfaceTexture(textureId)
        st.setOnFrameAvailableListener(this, handler)
        input = st
        onInput(st)
      } catch (e: Exception) {
        onError(e.message ?: "Preview could not start")
      }
    }
  }

  fun setViewSize(width: Int, height: Int) {
    viewWidth = width
    viewHeight = height
    handler.post { draw() }
  }

  fun setContentAspect(aspect: Float) {
    if (aspect > 0f) contentAspect = aspect
  }

  fun setViewports(list: List<Viewport>) {
    viewports = list
    handler.post { draw() }
  }

  fun release() {
    handler.post {
      if (released) return@post
      released = true
      input?.setOnFrameAvailableListener(null)
      input?.release()
      input = null
      if (program != 0) GLES20.glDeleteProgram(program)
      if (textureId != 0) GLES20.glDeleteTextures(1, intArrayOf(textureId), 0)
      if (display != EGL14.EGL_NO_DISPLAY) {
        EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
        EGL14.eglDestroySurface(display, surface)
        EGL14.eglDestroyContext(display, context)
        EGL14.eglTerminate(display)
      }
      display = EGL14.EGL_NO_DISPLAY
      // The view handed this texture over in onSurfaceTextureDestroyed; free it after EGL is gone.
      output.release()
      thread.quitSafely()
    }
  }

  override fun onFrameAvailable(st: SurfaceTexture) {
    if (released) return
    try {
      st.updateTexImage()
      st.getTransformMatrix(stMatrix)
      hasFrame = true
    } catch (_: Exception) {
      return
    }
    draw()
  }

  private fun draw() {
    if (released || !hasFrame || display == EGL14.EGL_NO_DISPLAY || input == null) return
    val w = viewWidth
    val h = viewHeight
    if (w <= 0 || h <= 0) return
    GLES20.glViewport(0, 0, w, h)
    GLES20.glClearColor(0f, 0f, 0f, 1f)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
    GLES20.glUseProgram(program)
    GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textureId)
    GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(program, "uST"), 1, false, stMatrix, 0)
    val list = viewports.ifEmpty { listOf(fullView(w, h)) }
    for (v in list) drawViewport(v, w, h)
    EGL14.eglSwapBuffers(display, surface)
  }

  /** Whole frame letterboxed in the view, used until the app sends a layout. */
  private fun fullView(w: Int, h: Int): Viewport {
    val viewAspect = w.toFloat() / h
    return if (viewAspect > contentAspect) {
      val dw = contentAspect / viewAspect
      Viewport(0f, 0f, 1f, 1f, (1f - dw) / 2f, 0f, dw, 1f)
    } else {
      val dh = viewAspect / contentAspect
      Viewport(0f, 0f, 1f, 1f, 0f, (1f - dh) / 2f, 1f, dh)
    }
  }

  private fun drawViewport(v: Viewport, w: Int, h: Int) {
    val x = (v.dx * w).toInt()
    val width = (v.dw * w).toInt()
    val height = (v.dh * h).toInt()
    // GL's origin is bottom-left; the rects use top-left.
    val y = h - ((v.dy + v.dh) * h).toInt()
    if (width <= 0 || height <= 0) return
    GLES20.glViewport(x, y, width, height)
    val u0 = v.sx
    val u1 = v.sx + v.sw
    val vTop = 1f - v.sy
    val vBottom = 1f - (v.sy + v.sh)
    texCoords.position(0)
    texCoords.put(floatArrayOf(u0, vBottom, u1, vBottom, u0, vTop, u1, vTop)).position(0)
    val aPos = GLES20.glGetAttribLocation(program, "aPos")
    val aTex = GLES20.glGetAttribLocation(program, "aTex")
    GLES20.glEnableVertexAttribArray(aPos)
    GLES20.glVertexAttribPointer(aPos, 2, GLES20.GL_FLOAT, false, 0, positions)
    GLES20.glEnableVertexAttribArray(aTex)
    GLES20.glVertexAttribPointer(aTex, 2, GLES20.GL_FLOAT, false, 0, texCoords)
    GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
  }

  private fun setUpEgl() {
    display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    check(display != EGL14.EGL_NO_DISPLAY) { "No EGL display" }
    val version = IntArray(2)
    check(EGL14.eglInitialize(display, version, 0, version, 1)) { "EGL init failed" }
    val attribs = intArrayOf(
      EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
      EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_NONE,
    )
    val configs = arrayOfNulls<EGLConfig>(1)
    val count = IntArray(1)
    check(EGL14.eglChooseConfig(display, attribs, 0, configs, 0, 1, count, 0) && count[0] > 0) { "No EGL config" }
    val config = configs[0] ?: error("No EGL config")
    context = EGL14.eglCreateContext(
      display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0,
    )
    check(context != EGL14.EGL_NO_CONTEXT) { "EGL context failed" }
    surface = EGL14.eglCreateWindowSurface(display, config, output, intArrayOf(EGL14.EGL_NONE), 0)
    check(surface != EGL14.EGL_NO_SURFACE) { "EGL surface failed" }
    check(EGL14.eglMakeCurrent(display, surface, surface, context)) { "EGL make current failed" }
  }

  private fun createExternalTexture(): Int {
    val ids = IntArray(1)
    GLES20.glGenTextures(1, ids, 0)
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, ids[0])
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
    return ids[0]
  }

  private fun buildProgram(): Int {
    val vs = compile(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER)
    val fs = compile(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER)
    val p = GLES20.glCreateProgram()
    GLES20.glAttachShader(p, vs)
    GLES20.glAttachShader(p, fs)
    GLES20.glLinkProgram(p)
    val ok = IntArray(1)
    GLES20.glGetProgramiv(p, GLES20.GL_LINK_STATUS, ok, 0)
    check(ok[0] == GLES20.GL_TRUE) { "Shader link failed: ${GLES20.glGetProgramInfoLog(p)}" }
    GLES20.glDeleteShader(vs)
    GLES20.glDeleteShader(fs)
    return p
  }

  private fun compile(type: Int, source: String): Int {
    val shader = GLES20.glCreateShader(type)
    GLES20.glShaderSource(shader, source)
    GLES20.glCompileShader(shader)
    val ok = IntArray(1)
    GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, ok, 0)
    check(ok[0] == GLES20.GL_TRUE) { "Shader compile failed: ${GLES20.glGetShaderInfoLog(shader)}" }
    return shader
  }

  companion object {
    private const val VERTEX_SHADER = """
      uniform mat4 uST;
      attribute vec4 aPos;
      attribute vec4 aTex;
      varying vec2 vTex;
      void main() {
        gl_Position = aPos;
        vTex = (uST * aTex).xy;
      }
    """

    private const val FRAGMENT_SHADER = """
      #extension GL_OES_EGL_image_external : require
      precision mediump float;
      varying vec2 vTex;
      uniform samplerExternalOES sTex;
      void main() {
        gl_FragColor = texture2D(sTex, vTex);
      }
    """

    private fun floatBuffer(values: FloatArray): FloatBuffer =
      ByteBuffer.allocateDirect(values.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer().apply {
        put(values)
        position(0)
      }
  }
}
