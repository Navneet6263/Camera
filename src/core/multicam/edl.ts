/**
 * Edit decision list for a virtual multi-camera edit: when to cut, and to
 * which angle. Cuts prefer natural pauses (cut hints) and respect shot length
 * limits. Deterministic: the same input always gives the same edit.
 */
import type { CropKeyframe, NormalizedRect } from '../engine/contract';
import type { ShotSize } from './angles';

export interface Shot {
  startMs: number;
  endMs: number;
  angle: ShotSize;
}

export interface EdlOptions {
  minShotMs: number;
  maxShotMs: number;
  /** Angles cycled in order; consecutive shots never repeat an angle. */
  pattern: readonly ShotSize[];
}

export const DEFAULT_EDL_OPTIONS: EdlOptions = {
  minShotMs: 2500,
  maxShotMs: 7000,
  pattern: ['wide', 'close', 'medium', 'close'],
};

/** Cut points in [from, to] from sorted hints, else null. */
function bestHint(
  hints: readonly number[],
  from: number,
  to: number,
  target: number,
): number | null {
  let best: number | null = null;
  for (const h of hints) {
    if (h < from || h > to) continue;
    if (best === null || Math.abs(h - target) < Math.abs(best - target)) best = h;
  }
  return best;
}

export function buildEdl(
  durationMs: number,
  cutHintsMs: readonly number[] = [],
  options: EdlOptions = DEFAULT_EDL_OPTIONS,
): Shot[] {
  const { minShotMs, maxShotMs, pattern } = options;
  if (durationMs <= 0 || pattern.length === 0) return [];
  if (minShotMs <= 0 || maxShotMs < minShotMs) {
    throw new Error('Invalid shot length limits');
  }
  const target = (minShotMs + maxShotMs) / 2;
  const hints = [...cutHintsMs].sort((a, b) => a - b);
  const shots: Shot[] = [];
  let start = 0;
  let i = 0;
  while (start < durationMs) {
    const remaining = durationMs - start;
    let end: number;
    if (remaining <= maxShotMs) {
      end = durationMs;
    } else {
      end =
        bestHint(hints, start + minShotMs, start + maxShotMs, start + target) ??
        Math.round(start + target);
      // Never leave a tail shorter than the minimum shot: move the cut back if
      // both shots can stay long enough, otherwise run this shot to the end.
      if (durationMs - end < minShotMs) {
        const split = durationMs - minShotMs;
        end = split - start >= minShotMs ? split : durationMs;
      }
    }
    let angle = pattern[i % pattern.length] as ShotSize;
    const previous = shots[shots.length - 1];
    if (previous && previous.angle === angle) {
      angle = pattern[(i + 1) % pattern.length] as ShotSize;
      i++;
    }
    shots.push({ startMs: start, endMs: end, angle });
    start = end;
    i++;
  }
  return shots;
}

/**
 * Converts shots to crop keyframes in SOURCE time for a 'step' export.
 * `offsetMs` is the trim start: the edit list is relative to it.
 */
export function shotsToKeyframes(
  shots: readonly Shot[],
  angles: Readonly<Record<ShotSize, NormalizedRect>>,
  offsetMs = 0,
): CropKeyframe[] {
  return shots.map((s) => ({ sourceTimeMs: offsetMs + s.startMs, rect: angles[s.angle] }));
}

/** Share of total time each angle is on screen (for the edit summary). */
export function angleShare(shots: readonly Shot[]): Record<ShotSize, number> {
  const total = shots.reduce((sum, s) => sum + (s.endMs - s.startMs), 0);
  const share: Record<ShotSize, number> = { wide: 0, medium: 0, close: 0 };
  if (total === 0) return share;
  for (const s of shots) share[s.angle] += (s.endMs - s.startMs) / total;
  return share;
}
