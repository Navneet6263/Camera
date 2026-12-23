/**
 * The contract between shared TypeScript and the native video engine
 * (modules/video-engine). Pure types only: no React Native imports.
 *
 * Rule: everything in a NativeExportJob is fully decided by src/core.
 * Native code executes it and never chooses sizes, codecs or bitrates.
 */

export type VideoCodec = 'hevc' | 'h264';

/** Normalised thermal level, mapped from Android PowerManager / iOS ProcessInfo. */
export type ThermalState = 'nominal' | 'fair' | 'serious' | 'critical' | 'unknown';

export interface MediaInfo {
  uri: string;
  durationMs: number;
  /** Encoded (stored) width, before rotation is applied. */
  width: number;
  /** Encoded (stored) height, before rotation is applied. */
  height: number;
  /** Clockwise rotation the player applies: 0, 90, 180 or 270. */
  rotationDegrees: number;
  /** Average frame rate; 0 when the container does not state it. */
  frameRate: number;
  /** Video MIME type as reported by the platform, e.g. "video/hevc". */
  videoMimeType: string;
  /** Overall bitrate in bits per second; 0 when unknown. */
  bitrate: number;
  hasAudio: boolean;
  /** True for HDR transfer functions (HLG / PQ). */
  isHdr: boolean;
  fileSizeBytes: number;
}

export interface CodecCapability {
  codec: VideoCodec;
  /** A hardware-accelerated encoder exists for this codec. */
  hardwareAccelerated: boolean;
  maxWidth: number;
  maxHeight: number;
}

export interface EncoderCapabilities {
  /** Only codecs the device can encode. Empty means no video encoder found. */
  codecs: CodecCapability[];
}

/** Rectangle in normalised coordinates (0..1) of the DISPLAYED (rotated) source frame. */
export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropMode = 'step' | 'linear';

/** Crop at a point in source time. One keyframe means a static crop. */
export interface CropKeyframe {
  sourceTimeMs: number;
  rect: NormalizedRect;
}

export interface NativeOutputSpec {
  width: number;
  height: number;
  frameRate: number;
  codec: VideoCodec;
  videoBitrate: number;
  audioBitrate: number;
  audioSampleRate: number;
}

/** A kept range of the source, in source time. */
export interface SourceSegment {
  startMs: number;
  endMs: number;
}

export interface NativeExportJob {
  jobId: string;
  sourceUri: string;
  /** Absolute file URI in app storage; the app moves it to the gallery afterwards. */
  outputUri: string;
  output: NativeOutputSpec;
  /** Sorted by sourceTimeMs, at least one entry. */
  crop: CropKeyframe[];
  /**
   * How to move between crop keyframes: 'step' holds each crop until the next
   * keyframe (hard cuts, virtual multi-cam); 'linear' interpolates (reframing).
   */
  cropMode: CropMode;
  /** Source ranges played one after another; one range is a plain trim. */
  segments: SourceSegment[];
  /** Playback speed factor, e.g. 0.5, 1, 2, 4. */
  speed: number;
  /** Convert HDR (HLG/PQ) to SDR while exporting. */
  toneMapToSdr: boolean;
  /** The source has an audio track to carry over. */
  hasAudio: boolean;
}

export interface ExportResult {
  jobId: string;
  outputUri: string;
  durationMs: number;
  fileSizeBytes: number;
  codec: VideoCodec;
  /** Encoded size; can differ from the request when the encoder had to fall back. */
  width: number;
  height: number;
}

/** A still frame written to app storage (editor previews). */
export interface FrameImage {
  uri: string;
  width: number;
  height: number;
  timeMs: number;
}

/** Raw measurements of one frame; src/core turns them into scores. */
export interface FrameMeasurement {
  timeMs: number;
  /** Mean luma 0..255. */
  meanLuma: number;
  /** Variance of the Laplacian of luma; higher means more fine detail (sharper). */
  laplacianVariance: number;
}

/** Audio loudness of the master, measured natively. */
export interface LoudnessEnvelope {
  /** Window length in milliseconds. */
  windowMs: number;
  /** One value per window in dBFS (0 = full scale, negative = quieter). */
  levelsDb: readonly number[];
}

export interface ExportProgressEvent {
  jobId: string;
  /** 0..1 */
  progress: number;
}

export interface ThermalStateEvent {
  state: ThermalState;
}

/** Error codes native code may reject with. Keep in sync with Kotlin and Swift. */
export type EngineErrorCode =
  | 'ERR_NOT_IMPLEMENTED'
  | 'ERR_PROBE_FAILED'
  | 'ERR_EXPORT_FAILED'
  | 'ERR_EXPORT_CANCELLED'
  | 'ERR_INVALID_JOB'
  | 'ERR_ENGINE_BUSY'
  | 'ERR_ANALYSIS_FAILED'
  | 'ERR_SERVICE_FAILED';
