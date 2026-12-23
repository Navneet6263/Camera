@file:OptIn(UnstableApi::class)

package com.shootonce.videoengine

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.SonicAudioProcessor
import androidx.media3.common.audio.SpeedProvider
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.AudioEncoderSettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import expo.modules.kotlin.exception.CodedException
import java.io.File
import kotlin.math.roundToInt

/** One constant playback speed for a whole item. */
private class ConstantSpeed(private val speed: Float) : SpeedProvider {
  override fun getSpeed(timeUs: Long): Float = speed

  override fun getNextSpeedChangeTimeUs(timeUs: Long): Long = C.TIME_UNSET
}

/**
 * Runs one export at a time with Media3 Transformer. Every public method must
 * be called on the main thread: Transformer is bound to the main looper.
 */
class VideoExporter(private val context: Context) {
  private class Running(
    val jobId: String,
    val transformer: Transformer,
    val outputPath: String,
    val onError: (CodedException) -> Unit,
  )

  private val main = Handler(Looper.getMainLooper())
  private var running: Running? = null

  fun start(
    job: ExportJobRecord,
    onProgress: (Double) -> Unit,
    onDone: (Map<String, Any?>) -> Unit,
    onError: (CodedException) -> Unit,
  ) {
    if (running != null) {
      onError(EngineBusyException())
      return
    }
    val outputPath = Uri.parse(job.outputUri).path
    if (job.jobId.isEmpty() || outputPath.isNullOrEmpty() || job.segments.isEmpty()) {
      onError(InvalidJobException("jobId, outputUri and segments are required"))
      return
    }
    if (job.output.width <= 0 || job.output.height <= 0) {
      onError(InvalidJobException("output size is missing"))
      return
    }
    File(outputPath).parentFile?.mkdirs()

    val transformer = buildTransformer(job, outputPath, onDone)
    running = Running(job.jobId, transformer, outputPath, onError)
    try {
      transformer.start(buildComposition(job), outputPath)
    } catch (e: Exception) {
      running = null
      onError(ExportFailedException(e.message ?: "could not start", e))
      return
    }
    pollProgress(job.jobId, transformer, onProgress)
  }

  /** Cancels the running export if it has this id; its promise rejects as cancelled. */
  fun cancel(jobId: String) {
    val current = running ?: return
    if (current.jobId != jobId) return
    current.transformer.cancel()
    running = null
    File(current.outputPath).delete()
    current.onError(ExportCancelledException(jobId))
  }

  fun cancelAll() {
    running?.let { cancel(it.jobId) }
  }

  private fun buildTransformer(
    job: ExportJobRecord,
    outputPath: String,
    onDone: (Map<String, Any?>) -> Unit,
  ): Transformer {
    val videoSettings = VideoEncoderSettings.Builder().setBitrate(job.output.videoBitrate).build()
    val audioSettings = AudioEncoderSettings.Builder().setBitrate(job.output.audioBitrate).build()
    val encoders = DefaultEncoderFactory.Builder(context)
      .setRequestedVideoEncoderSettings(videoSettings)
      .setRequestedAudioEncoderSettings(audioSettings)
      // If the device cannot encode exactly this, let Media3 pick the closest it can.
      .setEnableFallback(true)
      .build()
    val videoMime = if (job.output.codec == "hevc") MimeTypes.VIDEO_H265 else MimeTypes.VIDEO_H264

    return Transformer.Builder(context)
      .setVideoMimeType(videoMime)
      .setAudioMimeType(MimeTypes.AUDIO_AAC)
      .setEncoderFactory(encoders)
      .setLooper(Looper.getMainLooper())
      .addListener(object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          if (running?.jobId != job.jobId) return
          running = null
          val file = File(outputPath)
          val mime = exportResult.videoMimeType ?: videoMime
          onDone(
            mapOf(
              "jobId" to job.jobId,
              "outputUri" to Uri.fromFile(file).toString(),
              "durationMs" to exportResult.approximateDurationMs.toDouble(),
              "fileSizeBytes" to (if (exportResult.fileSizeBytes > 0) exportResult.fileSizeBytes else file.length()).toDouble(),
              "codec" to if (mime == MimeTypes.VIDEO_H265) "hevc" else "h264",
              "width" to exportResult.width,
              "height" to exportResult.height,
            ),
          )
        }

        override fun onError(
          composition: Composition,
          exportResult: ExportResult,
          exportException: ExportException,
        ) {
          val current = running ?: return
          if (current.jobId != job.jobId) return
          running = null
          File(outputPath).delete()
          current.onError(ExportFailedException(exportException.errorCodeName, exportException))
        }
      })
      .build()
  }

  private fun buildComposition(job: ExportJobRecord): Composition {
    val linear = job.cropMode == "linear"
    val frameRate = job.output.frameRate.roundToInt()
    val items = job.segments.map { segment ->
      val clipping = MediaItem.ClippingConfiguration.Builder()
        .setStartPositionMs(segment.startMs.toLong())
        .setEndPositionMs(segment.endMs.toLong())
        .build()
      val mediaItem = MediaItem.Builder()
        .setUri(job.sourceUri)
        .setClippingConfiguration(clipping)
        .build()
      val resample = SonicAudioProcessor().apply { setOutputSampleRateHz(job.output.audioSampleRate) }
      val crop = KeyframedCrop(
        job.crop,
        linear,
        segment.startMs,
        job.speed,
        job.output.width,
        job.output.height,
      )
      val builder = EditedMediaItem.Builder(mediaItem)
        .setRemoveAudio(!job.hasAudio)
        .setEffects(Effects(if (job.hasAudio) listOf(resample) else emptyList(), listOf(crop)))
      if (frameRate > 0) builder.setFrameRate(frameRate)
      if (job.speed != 1.0) builder.setSpeed(ConstantSpeed(job.speed.toFloat()))
      builder.build()
    }
    val sequence = if (job.hasAudio) {
      EditedMediaItemSequence.withAudioAndVideoFrom(items)
    } else {
      EditedMediaItemSequence.withVideoFrom(items)
    }
    val hdrMode = if (job.toneMapToSdr) {
      Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL
    } else {
      Composition.HDR_MODE_KEEP_HDR
    }
    return Composition.Builder(sequence).setHdrMode(hdrMode).build()
  }

  private fun pollProgress(jobId: String, transformer: Transformer, onProgress: (Double) -> Unit) {
    val holder = ProgressHolder()
    main.postDelayed(object : Runnable {
      override fun run() {
        val current = running ?: return
        if (current.jobId != jobId) return
        if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) {
          onProgress(holder.progress / 100.0)
        }
        main.postDelayed(this, PROGRESS_INTERVAL_MS)
      }
    }, PROGRESS_INTERVAL_MS)
  }

  companion object {
    private const val PROGRESS_INTERVAL_MS = 300L
  }
}
