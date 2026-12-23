@file:OptIn(UnstableApi::class)

package com.shootonce.videoengine

import android.graphics.Matrix
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.MatrixTransformation

/**
 * Crops a window that may change over time and scales it to the output size in
 * one GL pass. It only follows the keyframes it is given (src/core decides them).
 *
 * Keyframes are in source time. Media3 hands this effect the frames of one
 * clipped item with timestamps that already include the speed change, so source
 * time = segment start + (timestamp - first timestamp) x speed. Measuring from
 * the first timestamp seen keeps this correct whatever offset Media3 uses.
 */
class KeyframedCrop(
  keyframes: List<CropKeyframeRecord>,
  private val linear: Boolean,
  private val segmentStartMs: Double,
  private val speed: Double,
  private val outputWidth: Int,
  private val outputHeight: Int,
) : MatrixTransformation {
  private val frames = keyframes.sortedBy { it.sourceTimeMs }
  private var originUs: Long = C.TIME_UNSET

  override fun configure(inputWidth: Int, inputHeight: Int): Size = Size(outputWidth, outputHeight)

  override fun getMatrix(presentationTimeUs: Long): Matrix {
    if (originUs == C.TIME_UNSET || presentationTimeUs < originUs) {
      originUs = presentationTimeUs
    }
    val sourceMs = segmentStartMs + (presentationTimeUs - originUs) / 1000.0 * speed
    return matrixFor(rectAt(sourceMs))
  }

  private fun rectAt(timeMs: Double): DoubleArray {
    if (frames.isEmpty()) return doubleArrayOf(0.0, 0.0, 1.0, 1.0)
    var index = 0
    for (i in frames.indices) {
      if (frames[i].sourceTimeMs <= timeMs) index = i else break
    }
    val a = frames[index]
    val b = frames.getOrNull(index + 1)
    if (!linear || b == null || timeMs <= a.sourceTimeMs) return rectArray(a.rect)
    val span = b.sourceTimeMs - a.sourceTimeMs
    val t = if (span <= 0) 1.0 else ((timeMs - a.sourceTimeMs) / span).coerceIn(0.0, 1.0)
    val ra = rectArray(a.rect)
    val rb = rectArray(b.rect)
    return DoubleArray(4) { ra[it] + (rb[it] - ra[it]) * t }
  }

  private fun rectArray(r: NormalizedRectRecord) = doubleArrayOf(r.x, r.y, r.width, r.height)

  /** Maps the rect (top-left based, 0..1) to the full output in normalised device coordinates. */
  private fun matrixFor(r: DoubleArray): Matrix {
    val left = (2 * r[0] - 1).toFloat()
    val right = (2 * (r[0] + r[2]) - 1).toFloat()
    val top = (1 - 2 * r[1]).toFloat()
    val bottom = (1 - 2 * (r[1] + r[3])).toFloat()
    val matrix = Matrix()
    matrix.postTranslate(-(left + right) / 2f, -(bottom + top) / 2f)
    matrix.postScale(2f / (right - left), 2f / (top - bottom))
    return matrix
  }
}
