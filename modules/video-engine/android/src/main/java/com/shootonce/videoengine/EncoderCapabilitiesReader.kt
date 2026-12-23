package com.shootonce.videoengine

import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import android.os.Build

/** Lists which video codecs this device can encode, and how large. */
object EncoderCapabilitiesReader {
  private val CODECS = linkedMapOf(
    "hevc" to MediaFormat.MIMETYPE_VIDEO_HEVC,
    "h264" to MediaFormat.MIMETYPE_VIDEO_AVC,
  )

  fun read(): Map<String, Any?> {
    val encoders = MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos.filter { it.isEncoder }
    val result = CODECS.mapNotNull { (name, mime) -> describe(name, mime, encoders) }
    return mapOf("codecs" to result)
  }

  private fun describe(name: String, mime: String, encoders: List<MediaCodecInfo>): Map<String, Any?>? {
    val matching = encoders.filter { info -> info.supportedTypes.any { it.equals(mime, ignoreCase = true) } }
    if (matching.isEmpty()) return null
    val hardware = matching.filter(::isHardware)
    // Report the hardware encoder when one exists; that is what exports use.
    val best = (hardware.ifEmpty { matching }).maxByOrNull { maxArea(it, mime) } ?: return null
    val video = best.getCapabilitiesForType(mime).videoCapabilities ?: return null
    return mapOf(
      "codec" to name,
      "hardwareAccelerated" to hardware.isNotEmpty(),
      "maxWidth" to video.supportedWidths.upper,
      "maxHeight" to video.supportedHeights.upper,
    )
  }

  private fun maxArea(info: MediaCodecInfo, mime: String): Long {
    val video = info.getCapabilitiesForType(mime).videoCapabilities ?: return 0L
    return video.supportedWidths.upper.toLong() * video.supportedHeights.upper.toLong()
  }

  private fun isHardware(info: MediaCodecInfo): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      return info.isHardwareAccelerated
    }
    // Before Android 10 there is no flag; Google's software codecs use these prefixes.
    val name = info.name.lowercase()
    return !(name.startsWith("omx.google.") || name.startsWith("c2.android.") || name.contains(".sw."))
  }
}
