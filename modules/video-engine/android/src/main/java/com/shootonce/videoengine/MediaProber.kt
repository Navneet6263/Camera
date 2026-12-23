package com.shootonce.videoengine

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import java.io.File

/** Reads facts about a video file. Returns the MediaInfo shape of the contract. */
class MediaProber(private val context: Context) {

  fun probe(uriString: String): Map<String, Any?> {
    val uri = Uri.parse(uriString)
    try {
      val meta = readRetriever(uri)
      val track = readVideoTrack(uri)
      val durationMs = meta.durationMs
      val frameRate = when {
        track.frameRate > 0 -> track.frameRate
        meta.frameCount > 0 && durationMs > 0 -> meta.frameCount * 1000.0 / durationMs
        else -> 0.0
      }
      return mapOf(
        "uri" to uriString,
        "durationMs" to durationMs,
        "width" to meta.width,
        "height" to meta.height,
        "rotationDegrees" to meta.rotation,
        "frameRate" to frameRate,
        "videoMimeType" to track.mimeType,
        "bitrate" to meta.bitrate,
        "hasAudio" to meta.hasAudio,
        "isHdr" to track.isHdr,
        "fileSizeBytes" to fileSize(uri),
      )
    } catch (e: Exception) {
      throw ProbeFailedException(uriString, e)
    }
  }

  private class RetrieverInfo(
    val durationMs: Long,
    val width: Int,
    val height: Int,
    val rotation: Int,
    val bitrate: Long,
    val hasAudio: Boolean,
    val frameCount: Long,
  )

  private class TrackInfo(val mimeType: String, val frameRate: Double, val isHdr: Boolean)

  private fun readRetriever(uri: Uri): RetrieverInfo {
    val retriever = MediaMetadataRetriever()
    try {
      retriever.setDataSource(context, uri)
      fun long(key: Int): Long = retriever.extractMetadata(key)?.toLongOrNull() ?: 0L
      val frameCount = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        long(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)
      } else {
        0L
      }
      return RetrieverInfo(
        durationMs = long(MediaMetadataRetriever.METADATA_KEY_DURATION),
        width = long(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt(),
        height = long(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt(),
        rotation = long(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION).toInt(),
        bitrate = long(MediaMetadataRetriever.METADATA_KEY_BITRATE),
        hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes",
        frameCount = frameCount,
      )
    } finally {
      retriever.release()
    }
  }

  private fun readVideoTrack(uri: Uri): TrackInfo {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(context, uri, null)
      for (i in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(i)
        val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
        if (!mime.startsWith("video/")) continue
        val fps = if (format.containsKey(MediaFormat.KEY_FRAME_RATE)) {
          // Some muxers store the rate as a float, others as an int.
          runCatching { format.getInteger(MediaFormat.KEY_FRAME_RATE).toDouble() }
            .getOrElse { format.getFloat(MediaFormat.KEY_FRAME_RATE).toDouble() }
        } else {
          0.0
        }
        val transfer = if (format.containsKey(MediaFormat.KEY_COLOR_TRANSFER)) {
          format.getInteger(MediaFormat.KEY_COLOR_TRANSFER)
        } else {
          -1
        }
        val hdr = transfer == MediaFormat.COLOR_TRANSFER_ST2084 ||
          transfer == MediaFormat.COLOR_TRANSFER_HLG
        return TrackInfo(mime, fps, hdr)
      }
      return TrackInfo("", 0.0, false)
    } finally {
      extractor.release()
    }
  }

  private fun fileSize(uri: Uri): Long {
    if (uri.scheme == null || uri.scheme == "file") {
      return uri.path?.let { File(it).length() } ?: 0L
    }
    return context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: 0L
  }
}
