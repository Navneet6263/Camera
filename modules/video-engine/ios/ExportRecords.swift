import ExpoModulesCore

// Mirrors NativeExportJob in src/core/engine/contract.ts. Field names must match.

struct NormalizedRectRecord: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 1
  @Field var height: Double = 1
}

struct CropKeyframeRecord: Record {
  @Field var sourceTimeMs: Double = 0
  @Field var rect: NormalizedRectRecord = NormalizedRectRecord()
}

struct SourceSegmentRecord: Record {
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
}

struct OutputSpecRecord: Record {
  @Field var width: Int = 0
  @Field var height: Int = 0
  @Field var frameRate: Double = 0
  @Field var codec: String = "h264"
  @Field var videoBitrate: Int = 0
  @Field var audioBitrate: Int = 0
  @Field var audioSampleRate: Int = 0
}

struct ExportJobRecord: Record {
  @Field var jobId: String = ""
  @Field var sourceUri: String = ""
  @Field var outputUri: String = ""
  @Field var output: OutputSpecRecord = OutputSpecRecord()
  @Field var crop: [CropKeyframeRecord] = []
  @Field var cropMode: String = "step"
  @Field var segments: [SourceSegmentRecord] = []
  @Field var speed: Double = 1
  @Field var toneMapToSdr: Bool = false
  @Field var hasAudio: Bool = true
}
