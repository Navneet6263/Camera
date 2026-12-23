package com.shootonce.procamera

import android.content.Context
import android.graphics.SurfaceTexture
import android.os.Handler
import android.os.Looper
import android.util.Size
import android.view.TextureView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

/**
 * Camera2 preview for the Pro mode. The camera draws into a texture owned by
 * PreviewRenderer, which paints the main preview and any extra framings (PiP,
 * split, angle tiles) into this view on the GPU.
 */
class ProCameraView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext),
  TextureView.SurfaceTextureListener {

  override val shouldUseAndroidLayout = true

  private val onReady by EventDispatcher()
  private val onCameraError by EventDispatcher()
  private val onStats by EventDispatcher()

  private val main = Handler(Looper.getMainLooper())
  private val textureView = TextureView(context)
  private var session: ProCameraSession? = null
  private var previewSize: Size? = null
  private var renderer: PreviewRenderer? = null
  /** Texture the camera draws into; null until the renderer is ready. */
  private var cameraTexture: SurfaceTexture? = null
  private var viewports: List<PreviewRenderer.Viewport> = emptyList()

  private var cameraId: String? = null
  private var active = false
  private var spec = ProVideoSpecRecord()
  private var settings = ProSettingsRecord()
  /**
   * A take stopped because the camera closed under it (app sent to background):
   * the file is finalised first and handed to the next stopRecording() call.
   * Main thread only.
   */
  private var orphanWaiters: MutableList<(String?) -> Unit>? = null
  private var orphanPath: String? = null

  /** Bumped by props that need the camera reopened (camera, video format). */
  private var configKey = ""

  init {
    textureView.surfaceTextureListener = this
    addView(textureView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  fun setCameraId(id: String?) {
    cameraId = id
  }

  fun setActive(value: Boolean) {
    active = value
  }

  fun setVideoSpec(value: ProVideoSpecRecord) {
    spec = value
  }

  fun setViewports(value: List<ProViewportRecord>) {
    viewports = value.map {
      PreviewRenderer.Viewport(
        it.sx.toFloat(), it.sy.toFloat(), it.sw.toFloat(), it.sh.toFloat(),
        it.dx.toFloat(), it.dy.toFloat(), it.dw.toFloat(), it.dh.toFloat(),
      )
    }
    renderer?.setViewports(viewports)
  }

  fun setSettings(value: ProSettingsRecord) {
    settings = value
    session?.update(value)
  }

  /** Called after each batch of prop changes: open, reopen or close as needed. */
  fun commit() {
    val key = "${cameraId}|${spec.width}x${spec.height}@${spec.fps}|${spec.codec}|${spec.videoBitrate}|${spec.audio}"
    val shouldRun = active && cameraId != null && cameraTexture != null
    if (!shouldRun) {
      closeSession()
      return
    }
    if (session == null || key != configKey) {
      closeSession()
      configKey = key
      openSession()
    }
  }

  fun startRecording(path: String, rotationDegrees: Int, done: (Throwable?) -> Unit) {
    val s = session ?: return done(IllegalStateException("Camera is not ready"))
    orphanPath = null
    s.startRecording(path, rotationDegrees, done)
  }

  fun stopRecording(done: (String?) -> Unit) {
    orphanWaiters?.let {
      it.add(done)
      return
    }
    orphanPath?.let {
      orphanPath = null
      return done(it)
    }
    val s = session ?: return done(null)
    s.stopRecording(done)
  }

  private fun openSession() {
    val id = cameraId ?: return
    val texture = cameraTexture ?: return
    try {
      val s = ProCameraSession(context, id, spec, sessionListener)
      val size = s.choosePreviewSize()
      previewSize = size
      session = s
      renderer?.setContentAspect(s.uprightAspect(size))
      s.open(texture, size, settings)
    } catch (e: Exception) {
      onCameraError(mapOf("message" to (e.message ?: "Camera could not be opened")))
    }
  }

  private fun closeSession() {
    val s = session ?: return
    session = null
    if (s.isRecording) {
      val waiters = mutableListOf<(String?) -> Unit>()
      orphanWaiters = waiters
      // Posted to the camera thread before close(), so the file is finished first.
      s.stopRecording { path ->
        main.post {
          if (orphanWaiters === waiters) orphanWaiters = null
          if (waiters.isEmpty()) orphanPath = path else waiters.forEach { it(path) }
        }
      }
    }
    s.close()
  }

  private val sessionListener = object : ProCameraSession.Listener {
    override fun onReady(previewSize: Size) {
      main.post {
        this@ProCameraView.onReady(mapOf("previewWidth" to previewSize.width, "previewHeight" to previewSize.height))
      }
    }

    override fun onError(message: String) {
      main.post { onCameraError(mapOf("message" to message)) }
    }

    override fun onStats(iso: Int, exposureNs: Long, focusDiopters: Float, audioPeak: Double) {
      main.post {
        this@ProCameraView.onStats(
          mapOf(
            "iso" to iso,
            "exposureNs" to exposureNs.toDouble(),
            "focusDiopters" to focusDiopters.toDouble(),
            "audioPeak" to audioPeak,
          ),
        )
      }
    }
  }

  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
    val r = PreviewRenderer(surface)
    renderer = r
    r.setViewports(viewports)
    r.start(
      width,
      height,
      onInput = { texture -> main.post { if (renderer === r) { cameraTexture = texture; commit() } } },
      onError = { message -> main.post { onCameraError(mapOf("message" to message)) } },
    )
  }

  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
    renderer?.setViewSize(width, height)
  }

  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
    closeSession()
    cameraTexture = null
    renderer?.release()
    renderer = null
    // The renderer releases the texture once its EGL surface is gone.
    return false
  }

  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit

  override fun onDetachedFromWindow() {
    closeSession()
    super.onDetachedFromWindow()
  }
}
