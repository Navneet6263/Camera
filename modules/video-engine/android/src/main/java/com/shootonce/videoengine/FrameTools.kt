package com.shootonce.videoengine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max
import kotlin.math.roundToInt

/** Still frames for editor previews and raw sharpness/brightness measurements. */
class FrameTools(private val context: Context) {

  /** Writes the frame nearest `timeMs` as a JPEG whose longer side is at most `maxSize`. */
  fun extract(uri: String, timeMs: Double, maxSize: Int, outputUri: String): Map<String, Any?> {
    val path = Uri.parse(outputUri).path ?: throw AnalysisFailedException("frame output path", null)
    return withRetriever(uri) { retriever ->
      val bitmap = frameAt(retriever, timeMs, maxSize, MediaMetadataRetriever.OPTION_CLOSEST)
        ?: throw AnalysisFailedException("frame at $timeMs ms", null)
      val file = File(path)
      file.parentFile?.mkdirs()
      FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, it) }
      val result = mapOf(
        "uri" to Uri.fromFile(file).toString(),
        "width" to bitmap.width,
        "height" to bitmap.height,
        "timeMs" to timeMs,
      )
      bitmap.recycle()
      result
    }
  }

  /** Mean luma (0..255) and variance of the Laplacian of luma for each time. */
  fun measure(uri: String, timesMs: List<Double>, size: Int): List<Map<String, Any?>> =
    withRetriever(uri) { retriever ->
      timesMs.mapNotNull { timeMs ->
        val bitmap = frameAt(retriever, timeMs, size, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
          ?: return@mapNotNull null
        val metrics = lumaMetrics(bitmap)
        bitmap.recycle()
        mapOf(
          "timeMs" to timeMs,
          "meanLuma" to metrics.first,
          "laplacianVariance" to metrics.second,
        )
      }
    }

  private fun <T> withRetriever(uri: String, block: (MediaMetadataRetriever) -> T): T {
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(context, Uri.parse(uri))
      return block(retriever)
    } catch (e: AnalysisFailedException) {
      throw e
    } catch (e: Exception) {
      throw AnalysisFailedException(uri, e)
    } finally {
      retriever.release()
    }
  }

  private fun frameAt(retriever: MediaMetadataRetriever, timeMs: Double, maxSize: Int, option: Int): Bitmap? {
    val timeUs = (timeMs * 1000).toLong()
    val width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
    val height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
    val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
    val scale = if (width > 0 && height > 0) maxSize.toDouble() / max(width, height) else 1.0
    val canScale = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1 && scale < 1
    val raw: Bitmap? = if (canScale) {
      retriever.getScaledFrameAtTime(
        timeUs,
        option,
        (width * scale).roundToInt().coerceAtLeast(1),
        (height * scale).roundToInt().coerceAtLeast(1),
      )
    } else {
      retriever.getFrameAtTime(timeUs, option)
    }
    if (raw == null) return null
    return upright(fit(raw, maxSize), width, height, rotation)
  }

  private fun fit(bitmap: Bitmap, maxSize: Int): Bitmap {
    val longer = max(bitmap.width, bitmap.height)
    if (longer <= maxSize) return bitmap
    val scale = maxSize.toDouble() / longer
    val scaled = Bitmap.createScaledBitmap(
      bitmap,
      (bitmap.width * scale).roundToInt().coerceAtLeast(1),
      (bitmap.height * scale).roundToInt().coerceAtLeast(1),
      true,
    )
    if (scaled !== bitmap) bitmap.recycle()
    return scaled
  }

  /**
   * Some devices return frames in stored orientation, others already rotated.
   * When the bitmap still has the stored shape of a 90/270° video, rotate it.
   */
  private fun upright(bitmap: Bitmap, storedWidth: Int, storedHeight: Int, rotation: Int): Bitmap {
    if (rotation % 180 == 0 || storedWidth == storedHeight) {
      return if (rotation == 180) rotate(bitmap, 180) else bitmap
    }
    val stillStored = (bitmap.width > bitmap.height) == (storedWidth > storedHeight)
    return if (stillStored) rotate(bitmap, rotation) else bitmap
  }

  private fun rotate(bitmap: Bitmap, degrees: Int): Bitmap {
    val matrix = Matrix().apply { postRotate(degrees.toFloat()) }
    val rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    if (rotated !== bitmap) bitmap.recycle()
    return rotated
  }

  /** (mean luma, variance of the 4-neighbour Laplacian) using BT.601 luma weights. */
  private fun lumaMetrics(bitmap: Bitmap): Pair<Double, Double> {
    val w = bitmap.width
    val h = bitmap.height
    val pixels = IntArray(w * h)
    bitmap.getPixels(pixels, 0, w, 0, 0, w, h)
    val luma = DoubleArray(pixels.size) {
      val c = pixels[it]
      0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c)
    }
    val mean = luma.average()
    if (w < 3 || h < 3) return Pair(mean, 0.0)
    var sum = 0.0
    var sumSq = 0.0
    var n = 0
    for (y in 1 until h - 1) {
      for (x in 1 until w - 1) {
        val i = y * w + x
        val lap = 4 * luma[i] - luma[i - 1] - luma[i + 1] - luma[i - w] - luma[i + w]
        sum += lap
        sumSq += lap * lap
        n++
      }
    }
    val lapMean = sum / n
    return Pair(mean, sumSq / n - lapMean * lapMean)
  }

  companion object {
    private const val JPEG_QUALITY = 85
  }
}
