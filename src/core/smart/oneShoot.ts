/**
 * "One shoot, all work": turns one master into the full list of platform
 * exports with saved defaults, splitting long recordings for short-form
 * platforms and skipping platforms whose limits the clip cannot meet.
 */
import type { MediaInfo } from '../engine/contract';
import type { ExportIssue, ExportVariantSpec } from '../exportJob';
import { CENTER, type Point } from '../geometry';
import { getPreset, type PresetId } from '../presets';
import { fitTrimToMaxOutput, fullTrim, outputDurationMs, type Speed, type Trim } from '../timeline';
import { splitForMaxDuration } from './autoSplit';

export interface OneShootInput {
  source: MediaInfo;
  presetIds: readonly PresetId[];
  trim?: Trim;
  speed?: Speed;
  /** Subject centre (normalised); crops centre on it. */
  subjectCenter?: Point;
  /** Natural cut points in source time, e.g. from silence detection. */
  cutHintsMs?: readonly number[];
  /** Split long clips into several parts for platforms with a maximum length. */
  splitLongClips: boolean;
}

export interface PlannedVariant {
  spec: ExportVariantSpec;
  /** 1-based part number when a clip was split, else 1. */
  part: number;
  partCount: number;
}

export interface SkippedPreset {
  presetId: PresetId;
  reason: ExportIssue;
}

export interface OneShootPlan {
  variants: PlannedVariant[];
  skipped: SkippedPreset[];
}

export function planExportAll(input: OneShootInput): OneShootPlan {
  const trim = input.trim ?? fullTrim(input.source.durationMs);
  const speed = input.speed ?? 1;
  const cropCenter = input.subjectCenter ?? CENTER;
  const variants: PlannedVariant[] = [];
  const skipped: SkippedPreset[] = [];

  for (const presetId of new Set(input.presetIds)) {
    const preset = getPreset(presetId);
    const outMs = outputDurationMs(trim, speed);
    if (preset.minDurationMs !== undefined && outMs < preset.minDurationMs) {
      skipped.push({ presetId, reason: 'duration.tooShort' });
      continue;
    }
    let parts: Trim[] = [trim];
    if (preset.maxDurationMs !== undefined && outMs > preset.maxDurationMs) {
      parts = input.splitLongClips
        ? splitForMaxDuration(trim, speed, preset.maxDurationMs, input.cutHintsMs)
        : [fitTrimToMaxOutput(trim, speed, preset.maxDurationMs)];
      // A short final part may fall under the platform minimum; drop it.
      if (preset.minDurationMs !== undefined) {
        const min = preset.minDurationMs;
        parts = parts.filter((p) => outputDurationMs(p, speed) >= min);
      }
    }
    parts.forEach((part, i) => {
      variants.push({
        spec: { presetId, cropCenter, speed, trim: part },
        part: i + 1,
        partCount: parts.length,
      });
    });
  }
  return { variants, skipped };
}
