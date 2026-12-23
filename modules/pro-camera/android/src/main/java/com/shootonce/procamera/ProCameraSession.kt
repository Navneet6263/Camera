package com.shootonce.procamera

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.SurfaceTexture
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.media.MediaCodec
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.Range
import android.util.Size
import android.view.Surface
import kotlin.math.abs
import kotlin.math.roundToLong

/**
 * One open Camera2 device with a preview and a recording surface. All camera
 * work runs on its own thread; callbacks to the view arrive on that thread.
 * Applies settings exactly as given; it does not choose values.
 */
class ProCameraSession(
  private val context: Context,
  private val cameraId: String,
  private val spec: ProVideoSpecRecord,
  private val listener: Listener,
) {
  interface Listener {
    fun onReady(previewSize: Size)
    fun onError(message: String)
    fun onStats(iso: Int, exposureNs: Long, focusDiopters: Float, audioPeak: Double)
  }

  private val thread = HandlerThread("ProCamera").apply { start() }
  private val handler = Handler(thread.looper)
  private val manager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
  private val characteristics = manager.getCameraCharacteristics(cameraId)

  /** Width / height of a buffer of this size as shown upright in the phone's natural orientation. */
  fun uprightAspect(size: Size): Float {
    val orientation = characteristics.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 90
    return if (orientation % 180 == 90) size.height.toFloat() / size.width else size.width.toFloat() / size.height
  }
  private val recorderSurface: Surface = MediaCodec.createPersistentInputSurface()
  private val recorder = ProRecorder(context, spec, recorderSurface)

  private var device: CameraDevice? = null
  private var session: CameraCaptureSession? = null
  private var previewSurface: Surface? = null
  private var settings = ProSettingsRecord()
  /** Written on the camera thread; read from the UI thread to see if a take is running. */
  @Volatile private var recordingPath: String? = null

  val isRecording: Boolean
    get() = recordingPath != null
  private var lastStatsAt = 0L
  private var closed = false

  /** Preview buffer size: same aspect as the video, at most 1920 wide. */
  fun choosePreviewSize(): Size {
    val map = characteristics.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
    val sizes = map?.getOutputSizes(SurfaceTexture::class.java) ?: emptyArray()
    val aspect = spec.width.toDouble() / spec.height
    val matching = sizes
      .filter { abs(it.width.toDouble() / it.height - aspect) < 0.01 && it.width <= MAX_PREVIEW_WIDTH }
      .maxByOrNull { it.width * it.height }
    return matching ?: sizes.minByOrNull { abs(it.width - MAX_PREVIEW_WIDTH / 2) } ?: Size(1280, 720)
  }

  @SuppressLint("MissingPermission") // The app asks for CAMERA before showing this view.
  fun open(texture: SurfaceTexture, previewSize: Size, initial: ProSettingsRecord) {
    settings = initial
    handler.post {
      try {
        texture.setDefaultBufferSize(previewSize.width, previewSize.height)
        previewSurface = Surface(texture)
        recorder.prime()
        manager.openCamera(cameraId, deviceCallback(previewSize), handler)
      } catch (e: Exception) {
        listener.onError(e.message ?: "Camera could not be opened")
      }
    }
  }

  fun update(next: ProSettingsRecord) {
    handler.post {
      settings = next
      applyRequest()
    }
  }

  fun startRecording(path: String, rotationDegrees: Int, done: (Throwable?) -> Unit) {
    handler.post {
      try {
        check(session != null) { "Camera is not ready" }
        check(!recorder.isRecording) { "Already recording" }
        recorder.start(path, rotationDegrees)
        recordingPath = path
        applyRequest()
        done(null)
      } catch (e: Exception) {
        recordingPath = null
        done(e)
      }
    }
  }

  /** Calls back with the file path, or null when nothing usable was recorded. */
  fun stopRecording(done: (String?) -> Unit) {
    handler.post {
      val path = recordingPath
      recordingPath = null
      if (path == null) {
        done(null)
        return@post
      }
      applyRequest()
      done(if (recorder.stop(path)) path else null)
    }
  }

  fun close() {
    handler.post {
      if (closed) return@post
      closed = true
      recordingPath?.let { recorder.stop(it) }
      recordingPath = null
      try {
        session?.close()
      } catch (_: Exception) {
      }
      device?.close()
      session = null
      device = null
      previewSurface?.release()
      recorderSurface.release()
      thread.quitSafely()
    }
  }

  private fun deviceCallback(previewSize: Size) = object : CameraDevice.StateCallback() {
    override fun onOpened(camera: CameraDevice) {
      if (closed) {
        camera.close()
        return
      }
      device = camera
      val preview = previewSurface ?: return
      try {
        @Suppress("DEPRECATION")
        camera.createCaptureSession(listOf(preview, recorderSurface), sessionCallback(previewSize), handler)
      } catch (e: Exception) {
        listener.onError(e.message ?: "Capture session failed")
      }
    }

    override fun onDisconnected(camera: CameraDevice) {
      camera.close()
      device = null
      listener.onError("Camera disconnected")
    }

    override fun onError(camera: CameraDevice, error: Int) {
      camera.close()
      device = null
      listener.onError("Camera error $error")
    }
  }

  private fun sessionCallback(previewSize: Size) = object : CameraCaptureSession.StateCallback() {
    override fun onConfigured(s: CameraCaptureSession) {
      if (closed) return
      session = s
      applyRequest()
      listener.onReady(previewSize)
    }

    override fun onConfigureFailed(s: CameraCaptureSession) {
      listener.onError("This camera cannot use these settings")
    }
  }

  private val captureCallback = object : CameraCaptureSession.CaptureCallback() {
    override fun onCaptureCompleted(s: CameraCaptureSession, request: CaptureRequest, result: TotalCaptureResult) {
      val now = SystemClock.elapsedRealtime()
      if (now - lastStatsAt < STATS_INTERVAL_MS) return
      lastStatsAt = now
      listener.onStats(
        result.get(CaptureResult.SENSOR_SENSITIVITY) ?: 0,
        result.get(CaptureResult.SENSOR_EXPOSURE_TIME) ?: 0L,
        result.get(CaptureResult.LENS_FOCUS_DISTANCE) ?: 0f,
        recorder.audioPeak(),
      )
    }
  }

  private fun applyRequest() {
    val s = session ?: return
    val cam = device ?: return
    val preview = previewSurface ?: return
    try {
      val b = cam.createCaptureRequest(CameraDevice.TEMPLATE_RECORD)
      b.addTarget(preview)
      if (recordingPath != null) b.addTarget(recorderSurface)
      applySettings(b)
      s.setRepeatingRequest(b.build(), captureCallback, handler)
    } catch (e: Exception) {
      listener.onError(e.message ?: "Settings could not be applied")
    }
  }

  private fun applySettings(b: CaptureRequest.Builder) {
    val st = settings
    b.set(CaptureRequest.CONTROL_MODE, CameraMetadata.CONTROL_MODE_AUTO)
    b.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, Range(st.fpsMin, st.fpsMax))

    if (st.exposureMode == "manual") {
      b.set(CaptureRequest.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_OFF)
      b.set(CaptureRequest.SENSOR_SENSITIVITY, st.iso)
      b.set(CaptureRequest.SENSOR_EXPOSURE_TIME, st.exposureNs.roundToLong())
      b.set(CaptureRequest.SENSOR_FRAME_DURATION, (1e9 / st.fpsMax.coerceAtLeast(1)).roundToLong())
    } else {
      b.set(CaptureRequest.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_ON)
      b.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION, st.aeCompensationSteps)
      b.set(CaptureRequest.CONTROL_AE_LOCK, st.aeLocked)
    }
    b.set(
      CaptureRequest.FLASH_MODE,
      if (st.torch) CameraMetadata.FLASH_MODE_TORCH else CameraMetadata.FLASH_MODE_OFF,
    )

    if (st.focusMode == "manual") {
      b.set(CaptureRequest.CONTROL_AF_MODE, CameraMetadata.CONTROL_AF_MODE_OFF)
      b.set(CaptureRequest.LENS_FOCUS_DISTANCE, st.focusDiopters.toFloat())
    } else {
      b.set(CaptureRequest.CONTROL_AF_MODE, CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_VIDEO)
    }

    val awb = ProCapabilities.AWB_NAMES.entries.firstOrNull { it.value == st.awbMode }?.key
      ?: CameraMetadata.CONTROL_AWB_MODE_AUTO
    b.set(CaptureRequest.CONTROL_AWB_MODE, awb)
    b.set(CaptureRequest.CONTROL_AWB_LOCK, st.awbLocked)

    b.set(
      CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE,
      if (st.stabilization) {
        CameraMetadata.CONTROL_VIDEO_STABILIZATION_MODE_ON
      } else {
        CameraMetadata.CONTROL_VIDEO_STABILIZATION_MODE_OFF
      },
    )
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      b.set(CaptureRequest.CONTROL_ZOOM_RATIO, st.zoomRatio.toFloat())
    }
  }

  companion object {
    private const val MAX_PREVIEW_WIDTH = 1920
    private const val STATS_INTERVAL_MS = 250L
  }
}
