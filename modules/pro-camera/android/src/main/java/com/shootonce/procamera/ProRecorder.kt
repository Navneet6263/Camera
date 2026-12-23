package com.shootonce.procamera

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.view.Surface
import java.io.File

/**
 * MediaRecorder fed by the camera through a persistent input surface, so the
 * capture session never has to be rebuilt to start or stop recording.
 */
class ProRecorder(private val context: Context, private val spec: ProVideoSpecRecord, private val surface: Surface) {
  private var recorder: MediaRecorder? = null

  val isRecording: Boolean
    get() = recorder != null

  /** Configures the surface's size and format once, before the session uses it. */
  fun prime() {
    val r = create()
    try {
      configure(r, File(context.cacheDir, "pro-camera-prime.mp4").absolutePath, 0)
    } finally {
      r.release()
      File(context.cacheDir, "pro-camera-prime.mp4").delete()
    }
  }

  fun start(path: String, rotationDegrees: Int) {
    val r = create()
    try {
      configure(r, path, rotationDegrees)
      r.start()
      recorder = r
    } catch (e: Exception) {
      r.release()
      File(path).delete()
      throw e
    }
  }

  /** True when a playable file was written. */
  fun stop(path: String): Boolean {
    val r = recorder ?: return false
    recorder = null
    return try {
      r.stop()
      true
    } catch (e: RuntimeException) {
      // Thrown when no frames were recorded; the file is unusable.
      File(path).delete()
      false
    } finally {
      r.release()
    }
  }

  /** Peak audio level since the previous call, 0..1; -1 when not recording or no audio. */
  fun audioPeak(): Double {
    val r = recorder ?: return -1.0
    if (!spec.audio) return -1.0
    return try {
      r.maxAmplitude / 32767.0
    } catch (e: Exception) {
      -1.0
    }
  }

  private fun create(): MediaRecorder =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      MediaRecorder(context)
    } else {
      @Suppress("DEPRECATION")
      MediaRecorder()
    }

  // MediaRecorder requires this exact call order.
  private fun configure(r: MediaRecorder, path: String, rotationDegrees: Int) {
    if (spec.audio) r.setAudioSource(MediaRecorder.AudioSource.CAMCORDER)
    r.setVideoSource(MediaRecorder.VideoSource.SURFACE)
    r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
    r.setOutputFile(path)
    r.setVideoEncodingBitRate(spec.videoBitrate)
    r.setVideoFrameRate(spec.fps)
    r.setVideoSize(spec.width, spec.height)
    r.setVideoEncoder(
      if (spec.codec == "hevc") MediaRecorder.VideoEncoder.HEVC else MediaRecorder.VideoEncoder.H264,
    )
    if (spec.audio) {
      r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      r.setAudioEncodingBitRate(spec.audioBitrate)
      r.setAudioSamplingRate(spec.audioSampleRate)
    }
    r.setInputSurface(surface)
    r.setOrientationHint(rotationDegrees)
    r.prepare()
  }
}
