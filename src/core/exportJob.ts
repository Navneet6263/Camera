/**
 * Export job model: what the user asked for (ExportVariantSpec), its queue
 * state (ExportJob) and the fully-resolved job handed to native code.
 */
import type {
  CropKeyframe,
  EncoderCapabilities,
  MediaInfo,
  NativeExportJob,
  NormalizedRect,
  SourceSegment,
  VideoCodec,
} from './engine/contract';
import { audioSettings, chooseCodec, outputFrameRate, videoBitrate } from './encoding';
import { chooseOutputSize, cropPixelSize, cropRectAt, displaySize, type Point } from './geometry';
import { getPreset, type PresetId } from './presets';
import { virtualAngles } from './multicam/angles';
import { shotsToKeyframes, type Shot } from './multicam/edl';
import { isSpeed, validateTrim, type Speed, type Trim } from './timeline';

/** Shortest kept range worth exporting; shorter pieces are dropped (about 3 frames at 30 fps). */
export const MIN_SEGMENT_MS = 100;

export interface MulticamSpec {
  /** Shot list in source time, e.g. from buildEdl. */
  shots: Shot[];
  /** Subject box in the displayed source frame, when known. */
  subject?: NormalizedRect;
}

export interface ExportVariantSpec {
  presetId: PresetId;
  /** Crop centre, normalised to the displayed source frame. */
  cropCenter: Point;
  speed: Speed;
  trim: Trim;
  /** Source ranges to keep inside the trim (silence removal). Omitted = the whole trim. */
  keep?: SourceSegment[];
  /** Virtual multi-cam: cut between wide / medium / close crops. */
  multicam?: MulticamSpec;
}

export type ExportJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface ExportJob {
  id: string;
  projectId: string;
  spec: ExportVariantSpec;
  status: ExportJobStatus;
  /** 0..1 */
  progress: number;
  outputUri: string | null;
  errorCode: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Issue codes double as i18n keys under "errors.". */
export type ExportIssue =
  | 'trim.notFinite'
  | 'trim.negativeStart'
  | 'trim.pastEnd'
  | 'trim.tooShort'
  | 'speed.invalid'
  | 'crop.invalidCenter'
  | 'source.invalid'
  | 'duration.tooShort'
  | 'duration.tooLong'
  | 'codec.unavailable';

export type BuildResult =
  { ok: true; job: NativeExportJob; codecReason: string } | { ok: false; issues: ExportIssue[] };

const TRANSITIONS: Readonly<Record<ExportJobStatus, readonly ExportJobStatus[]>> = {
  queued: ['running', 'cancelled'],
  running: ['completed', 'failed', 'cancelled', 'queued'],
  completed: [],
  failed: ['queued'],
  cancelled: ['queued'],
};

export function canTransition(from: ExportJobStatus, to: ExportJobStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** True when the queue will not run this job again unless the user retries it. */
export function isFinished(status: ExportJobStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

/**
 * Returns the job in its new state. Throws on an illegal transition so queue
 * bugs fail loudly in tests instead of corrupting the database.
 */
export function transition(
  job: ExportJob,
  to: ExportJobStatus,
  now: number,
  patch: Partial<Pick<ExportJob, 'progress' | 'outputUri' | 'errorCode'>> = {},
): ExportJob {
  if (!canTransition(job.status, to)) {
    throw new Error(`Illegal export job transition ${job.status} -> ${to}`);
  }
  const progress = to === 'completed' ? 1 : to === 'queued' ? 0 : (patch.progress ?? job.progress);
  return {
    ...job,
    ...patch,
    status: to,
    progress,
    errorCode: to === 'failed' ? (patch.errorCode ?? job.errorCode) : null,
    updatedAt: now,
  };
}

export function createExportJob(
  id: string,
  projectId: string,
  spec: ExportVariantSpec,
  now: number,
): ExportJob {
  return {
    id,
    projectId,
    spec,
    status: 'queued',
    progress: 0,
    outputUri: null,
    errorCode: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** Ranges of the trim that are exported, in order, without slivers. */
export function exportSegments(spec: Pick<ExportVariantSpec, 'trim' | 'keep'>): SourceSegment[] {
  const ranges = spec.keep ?? [spec.trim];
  return ranges
    .map((r) => ({
      startMs: Math.max(r.startMs, spec.trim.startMs),
      endMs: Math.min(r.endMs, spec.trim.endMs),
    }))
    .filter((r) => r.endMs - r.startMs >= MIN_SEGMENT_MS)
    .sort((a, b) => a.startMs - b.startMs);
}

/** Length of the exported video. */
export function segmentsOutputMs(segments: readonly SourceSegment[], speed: number): number {
  return segments.reduce((sum, s) => sum + (s.endMs - s.startMs), 0) / speed;
}

function isUnitPoint(p: Point): boolean {
  return (
    Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
  );
}

export interface BuildInput {
  jobId: string;
  outputUri: string;
  source: MediaInfo;
  spec: ExportVariantSpec;
  caps: EncoderCapabilities;
  preferHevc: boolean;
}

/** Validates a variant and resolves every number native code needs. */
export function buildNativeJob(input: BuildInput): BuildResult {
  const { source, spec } = input;
  const preset = getPreset(spec.presetId);
  const issues: ExportIssue[] = [];

  if (!(source.width > 0 && source.height > 0 && source.durationMs > 0)) {
    return { ok: false, issues: ['source.invalid'] };
  }
  issues.push(...validateTrim(spec.trim, source.durationMs));
  if (!isSpeed(spec.speed)) {
    issues.push('speed.invalid');
  }
  if (!isUnitPoint(spec.cropCenter)) {
    issues.push('crop.invalidCenter');
  }
  const segments = exportSegments(spec);
  if (issues.length === 0 && segments.length === 0) {
    issues.push('trim.tooShort');
  }
  if (issues.length === 0) {
    const outMs = segmentsOutputMs(segments, spec.speed);
    if (preset.minDurationMs !== undefined && outMs < preset.minDurationMs) {
      issues.push('duration.tooShort');
    }
    if (preset.maxDurationMs !== undefined && outMs > preset.maxDurationMs) {
      issues.push('duration.tooLong');
    }
  }
  if (issues.length > 0) {
    return { ok: false, issues };
  }

  const display = displaySize(source, source.rotationDegrees);
  const rect = cropRectAt(display, preset.aspect, spec.cropCenter);
  const size = chooseOutputSize(preset.sizes, cropPixelSize(display, rect));
  const choice = chooseCodec(preset, input.caps, size, input.preferHevc);
  if (!choice) {
    return { ok: false, issues: ['codec.unavailable'] };
  }
  const codec: VideoCodec = choice.codec;
  const frameRate = outputFrameRate(source.frameRate, preset);
  const audio = audioSettings();
  const crop: CropKeyframe[] = spec.multicam
    ? shotsToKeyframes(
        spec.multicam.shots,
        virtualAngles({
          master: display,
          aspect: preset.aspect,
          output: size,
          subject: spec.multicam.subject,
        }),
      )
    : [{ sourceTimeMs: segments[0]!.startMs, rect }];

  return {
    ok: true,
    codecReason: choice.reason,
    job: {
      jobId: input.jobId,
      sourceUri: source.uri,
      outputUri: input.outputUri,
      output: {
        width: size.width,
        height: size.height,
        frameRate,
        codec,
        videoBitrate: videoBitrate(size, frameRate, codec, preset),
        audioBitrate: audio.bitrate,
        audioSampleRate: audio.sampleRate,
      },
      crop: crop.length > 0 ? crop : [{ sourceTimeMs: segments[0]!.startMs, rect }],
      cropMode: 'step',
      segments,
      speed: spec.speed,
      // Platform HDR delivery is not verified for every preset yet, so exports are SDR.
      toneMapToSdr: source.isHdr,
      hasAudio: source.hasAudio,
    },
  };
}
