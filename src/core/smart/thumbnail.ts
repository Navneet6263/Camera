/**
 * Picks the best thumbnail frame per platform from analysed frame samples.
 * Samples come from native analysis (sharpness, brightness, detected face).
 */
import type { FrameMeasurement, NormalizedRect } from '../engine/contract';

export interface FrameSample {
  timeMs: number;
  /** 0..1, higher is sharper. */
  sharpness: number;
  /** 0..1 mean brightness. */
  brightness: number;
  /** Largest face, normalised to the master frame, if any. */
  face?: NormalizedRect;
}

/** Weights of the score; tunable, not platform numbers. */
export const THUMBNAIL_WEIGHTS = { sharpness: 0.5, exposure: 0.2, face: 0.3 } as const;

/** A face covering this share of the crop area gets the full face score. */
export const FULL_FACE_SHARE = 0.1;

/** 1 at mid brightness, 0 for black or blown-out frames. */
export function exposureScore(brightness: number): number {
  return Math.max(0, 1 - Math.abs(brightness - 0.5) * 2);
}

function faceInside(face: NormalizedRect, crop: NormalizedRect): boolean {
  return (
    face.x >= crop.x &&
    face.y >= crop.y &&
    face.x + face.width <= crop.x + crop.width &&
    face.y + face.height <= crop.y + crop.height
  );
}

/**
 * Score of a frame for a crop. A face counts only when it is fully inside
 * the crop; bigger faces (relative to the crop) score higher.
 */
export function frameScore(sample: FrameSample, crop?: NormalizedRect): number {
  const w = THUMBNAIL_WEIGHTS;
  let face = 0;
  if (sample.face && (!crop || faceInside(sample.face, crop))) {
    const cropArea = crop ? crop.width * crop.height : 1;
    face = Math.min(1, (sample.face.width * sample.face.height) / cropArea / FULL_FACE_SHARE);
  }
  return (
    w.sharpness * sample.sharpness + w.exposure * exposureScore(sample.brightness) + w.face * face
  );
}

/** Best sample for a crop; the earliest wins a tie. Null when there are no samples. */
export function pickThumbnail(
  samples: readonly FrameSample[],
  crop?: NormalizedRect,
): FrameSample | null {
  let best: FrameSample | null = null;
  let bestScore = -Infinity;
  for (const s of samples) {
    const score = frameScore(s, crop);
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Turns native measurements into scores: brightness is mean luma on 0..1, and
 * sharpness is relative to the sharpest sampled frame (sharpness has no absolute
 * scale across scenes, so only frames of the same recording are compared).
 */
export function toFrameSamples(measurements: readonly FrameMeasurement[]): FrameSample[] {
  let max = 0;
  for (const m of measurements) max = Math.max(max, m.laplacianVariance);
  return measurements.map((m) => ({
    timeMs: m.timeMs,
    brightness: Math.min(1, Math.max(0, m.meanLuma / 255)),
    sharpness: max > 0 ? m.laplacianVariance / max : 0,
  }));
}

/** `count` times spread evenly inside [startMs, endMs], away from the very edges. */
export function sampleTimes(startMs: number, endMs: number, count: number): number[] {
  const length = endMs - startMs;
  if (count <= 0 || length <= 0) return [];
  const step = length / count;
  return Array.from({ length: count }, (_, i) => Math.round(startMs + step * (i + 0.5)));
}
