/**
 * Types of the native video engine. The data shapes are owned by src/core so
 * that business rules and their tests live in one platform-independent place.
 */
import type {
  EncoderCapabilities,
  ExportProgressEvent,
  ExportResult,
  FrameImage,
  FrameMeasurement,
  LoudnessEnvelope,
  MediaInfo,
  NativeExportJob,
  ThermalState,
  ThermalStateEvent,
} from '../../../src/core/engine/contract';

export type {
  CodecCapability,
  CropKeyframe,
  CropMode,
  EncoderCapabilities,
  EngineErrorCode,
  ExportProgressEvent,
  ExportResult,
  FrameImage,
  FrameMeasurement,
  LoudnessEnvelope,
  MediaInfo,
  NativeExportJob,
  NativeOutputSpec,
  SourceSegment,
  NormalizedRect,
  ThermalState,
  ThermalStateEvent,
  VideoCodec,
} from '../../../src/core/engine/contract';

export type VideoEngineEvents = {
  onExportProgress(event: ExportProgressEvent): void;
  onThermalStateChange(event: ThermalStateEvent): void;
};

/** The typed surface the app calls. Implemented natively on Android and iOS. */
export interface VideoEngineApi {
  probe(uri: string): Promise<MediaInfo>;
  getEncoderCapabilities(): Promise<EncoderCapabilities>;
  exportVariant(job: NativeExportJob): Promise<ExportResult>;
  /** Rejects the running exportVariant call with ERR_EXPORT_CANCELLED. */
  cancel(jobId: string): Promise<void>;
  /** JPEG of the frame nearest timeMs; longer side at most maxSize. */
  extractFrame(
    uri: string,
    timeMs: number,
    maxSize: number,
    outputUri: string,
  ): Promise<FrameImage>;
  /** Raw brightness/sharpness of frames near each time, measured at `size` pixels. */
  measureFrames(uri: string, timesMs: number[], size: number): Promise<FrameMeasurement[]>;
  /** RMS loudness per window of the audio track; empty when there is no audio. */
  analyzeAudio(uri: string, windowMs: number): Promise<LoudnessEnvelope>;
  /** Android: keeps exports running in the background with a notification. */
  startExportService(title: string, text: string): Promise<void>;
  stopExportService(): Promise<void>;
  getThermalState(): ThermalState;
}
