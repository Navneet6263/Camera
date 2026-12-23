/**
 * Splits one long recording into parts that fit a platform's maximum length
 * (e.g. YouTube Shorts), cutting at natural pauses when possible.
 */
import type { Trim } from '../timeline';

/** A cut earlier than this share of the maximum is not worth it; cut hard instead. */
export const MIN_PART_SHARE = 0.6;

/**
 * Splits `trim` into source ranges whose output length (after `speed`) is at
 * most `maxOutputMs`. Uses the latest cut hint inside the allowed window.
 */
export function splitForMaxDuration(
  trim: Trim,
  speed: number,
  maxOutputMs: number,
  cutHintsMs: readonly number[] = [],
): Trim[] {
  if (!(speed > 0) || !(maxOutputMs > 0)) throw new Error('Invalid speed or maximum');
  const maxSource = Math.floor(maxOutputMs * speed);
  const minSource = Math.floor(maxSource * MIN_PART_SHARE);
  const hints = [...cutHintsMs].sort((a, b) => a - b);
  const parts: Trim[] = [];
  let start = trim.startMs;
  while (trim.endMs - start > maxSource) {
    const windowStart = start + minSource;
    const windowEnd = start + maxSource;
    const hint = hints.filter((h) => h >= windowStart && h <= windowEnd).pop();
    const end = hint ?? windowEnd;
    parts.push({ startMs: start, endMs: end });
    start = end;
  }
  parts.push({ startMs: start, endMs: trim.endMs });
  return parts;
}
