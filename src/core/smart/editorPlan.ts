/**
 * Turns the editor's choices into export variants: one shoot, every platform.
 * Combines silence removal (jump cuts), virtual multi-cam (angle cuts at pauses),
 * per-platform crop and auto-split into one plan.
 */
import type { LoudnessEnvelope, MediaInfo, NormalizedRect } from '../engine/contract';
import { CENTER, type Point } from '../geometry';
import { buildEdl, DEFAULT_EDL_OPTIONS, type Shot } from '../multicam/edl';
import type { PresetId } from '../presets';
import type { Speed, Trim } from '../timeline';
import {
  clipToTrim,
  cutHints,
  DEFAULT_SILENCE_OPTIONS,
  detectSilences,
  keepSegments,
  type SilenceOptions,
} from './audio';
import { planExportAll, type OneShootPlan } from './oneShoot';

export interface EditorChoices {
  source: MediaInfo;
  presetIds: readonly PresetId[];
  trim: Trim;
  speed: Speed;
  /** Crop centre per platform; missing platforms are centred. */
  cropCenters: Partial<Record<PresetId, Point>>;
  /** Loudness of the master, when it has been analysed. */
  envelope: LoudnessEnvelope | null;
  removeSilences: boolean;
  silenceOptions?: SilenceOptions;
  multicam: boolean;
  /** Subject box for multi-cam framing, when known. */
  subject?: NormalizedRect;
  splitLongClips: boolean;
}

/** Shots for one part, in source time, cutting at pauses inside the part. */
export function shotsForPart(part: Trim, hintsMs: readonly number[]): Shot[] {
  const length = part.endMs - part.startMs;
  const local = hintsMs
    .filter((h) => h > part.startMs && h < part.endMs)
    .map((h) => h - part.startMs);
  return buildEdl(length, local, DEFAULT_EDL_OPTIONS).map((s) => ({
    ...s,
    startMs: s.startMs + part.startMs,
    endMs: s.endMs + part.startMs,
  }));
}

export function planEditorExport(choices: EditorChoices): OneShootPlan {
  const options = choices.silenceOptions ?? DEFAULT_SILENCE_OPTIONS;
  const silences = choices.envelope ? detectSilences(choices.envelope, options) : [];
  const hints = cutHints(silences);
  const keep =
    choices.removeSilences && choices.envelope
      ? clipToTrim(keepSegments(choices.source.durationMs, silences, options.padMs), choices.trim)
      : undefined;

  const plan = planExportAll({
    source: choices.source,
    presetIds: choices.presetIds,
    trim: choices.trim,
    speed: choices.speed,
    cutHintsMs: hints,
    splitLongClips: choices.splitLongClips,
  });

  return {
    skipped: plan.skipped,
    variants: plan.variants.map((v) => ({
      ...v,
      spec: {
        ...v.spec,
        cropCenter: choices.cropCenters[v.spec.presetId] ?? CENTER,
        ...(keep ? { keep } : {}),
        ...(choices.multicam
          ? {
              multicam: {
                shots: shotsForPart(v.spec.trim, hints),
                ...(choices.subject ? { subject: choices.subject } : {}),
              },
            }
          : {}),
      },
    })),
  };
}
