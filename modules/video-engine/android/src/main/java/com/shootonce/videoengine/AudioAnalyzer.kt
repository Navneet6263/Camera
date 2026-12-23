package com.shootonce.videoengine

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.nio.ByteOrder
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sqrt

/**
 * Decodes the audio track and measures loudness (RMS, dBFS) per window.
 * Only measurement: deciding what is silence happens in src/core/smart/audio.ts.
 */
class AudioAnalyzer(private val context: Context) {

  fun analyze(uri: String, windowMs: Int): Map<String, Any?> {
    if (windowMs <= 0) throw AnalysisFailedException("audio (windowMs must be positive)", null)
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      extractor.setDataSource(context, Uri.parse(uri), null)
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: return mapOf("windowMs" to windowMs, "levelsDb" to emptyList<Double>())

      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val decoder = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
      codec = decoder
      decoder.configure(format, null, null, 0)
      decoder.start()

      val meter = WindowMeter(
        windowMs,
        format.getInteger(MediaFormat.KEY_SAMPLE_RATE),
        format.getInteger(MediaFormat.KEY_CHANNEL_COUNT),
      )
      var isFloat = false
      var idleLoops = 0
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      while (!outputDone) {
        if (!inputDone) {
          val inIndex = decoder.dequeueInputBuffer(TIMEOUT_US)
          if (inIndex >= 0) {
            val buffer = decoder.getInputBuffer(inIndex)!!
            val size = extractor.readSampleData(buffer, 0)
            if (size < 0) {
              decoder.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              decoder.queueInputBuffer(inIndex, 0, size, extractor.sampleTime, 0)
              extractor.advance()
            }
          }
        }
        val outIndex = decoder.dequeueOutputBuffer(info, TIMEOUT_US)
        when {
          outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
            val out = decoder.outputFormat
            meter.setFormat(
              out.getInteger(MediaFormat.KEY_SAMPLE_RATE),
              out.getInteger(MediaFormat.KEY_CHANNEL_COUNT),
            )
            isFloat = out.containsKey(MediaFormat.KEY_PCM_ENCODING) &&
              out.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
          }
          outIndex >= 0 -> {
            val buffer = decoder.getOutputBuffer(outIndex)!!
            buffer.position(info.offset)
            buffer.limit(info.offset + info.size)
            buffer.order(ByteOrder.nativeOrder())
            if (isFloat) {
              val samples = buffer.asFloatBuffer()
              while (samples.hasRemaining()) meter.add(samples.get().toDouble())
            } else {
              val samples = buffer.asShortBuffer()
              while (samples.hasRemaining()) meter.add(samples.get() / 32768.0)
            }
            decoder.releaseOutputBuffer(outIndex, false)
            if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true
            idleLoops = 0
          }
          // Some decoders never flag the end; stop after a long quiet spell once input is done.
          inputDone && ++idleLoops > MAX_IDLE_LOOPS -> outputDone = true
        }
      }
      return mapOf("windowMs" to windowMs, "levelsDb" to meter.finish())
    } catch (e: AnalysisFailedException) {
      throw e
    } catch (e: Exception) {
      throw AnalysisFailedException("audio of $uri", e)
    } finally {
      try {
        codec?.stop()
      } catch (_: Exception) {
      }
      codec?.release()
      extractor.release()
    }
  }

  /** Collects interleaved samples into fixed-length windows. */
  private class WindowMeter(private val windowMs: Int, sampleRate: Int, channels: Int) {
    private val levels = ArrayList<Double>()
    private var perWindow = samplesPerWindow(sampleRate, channels)
    private var sumSq = 0.0
    private var count = 0

    fun setFormat(sampleRate: Int, channels: Int) {
      perWindow = samplesPerWindow(sampleRate, channels)
    }

    fun add(sample: Double) {
      sumSq += sample * sample
      count++
      if (count >= perWindow) flush()
    }

    fun finish(): List<Double> {
      if (count > 0) flush()
      return levels
    }

    private fun flush() {
      val rms = sqrt(sumSq / max(count, 1))
      // Floor keeps digital silence finite for JSON.
      levels.add(max(FLOOR_DB, 20 * log10(max(rms, 1e-10))))
      sumSq = 0.0
      count = 0
    }

    private fun samplesPerWindow(sampleRate: Int, channels: Int) =
      max(1, (sampleRate.toLong() * channels * windowMs / 1000).toInt())
  }

  companion object {
    private const val TIMEOUT_US = 10_000L
    private const val FLOOR_DB = -100.0
    private const val MAX_IDLE_LOOPS = 300
  }
}
