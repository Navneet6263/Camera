package com.shootonce.videoengine

import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

// Mirrors NativeExportJob in src/core/engine/contract.ts. Field names must match.

class NormalizedRectRecord : Record {
  @Field val x: Double = 0.0
  @Field val y: Double = 0.0
  @Field val width: Double = 1.0
  @Field val height: Double = 1.0
}

class CropKeyframeRecord : Record {
  @Field val sourceTimeMs: Double = 0.0
  @Field val rect: NormalizedRectRecord = NormalizedRectRecord()
}

class SourceSegmentRecord : Record {
  @Field val startMs: Double = 0.0
  @Field val endMs: Double = 0.0
}

class OutputSpecRecord : Record {
  @Field val width: Int = 0
  @Field val height: Int = 0
  @Field val frameRate: Double = 0.0
  @Field val codec: String = "h264"
  @Field val videoBitrate: Int = 0
  @Field val audioBitrate: Int = 0
  @Field val audioSampleRate: Int = 0
}

class ExportJobRecord : Record {
  @Field val jobId: String = ""
  @Field val sourceUri: String = ""
  @Field val outputUri: String = ""
  @Field val output: OutputSpecRecord = OutputSpecRecord()
  @Field val crop: List<CropKeyframeRecord> = emptyList()
  @Field val cropMode: String = "step"
  @Field val segments: List<SourceSegmentRecord> = emptyList()
  @Field val speed: Double = 1.0
  @Field val toneMapToSdr: Boolean = false
  @Field val hasAudio: Boolean = true
}
