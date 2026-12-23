/**
 * Trim and speed model. Times are integer milliseconds of the SOURCE clip
 * unless the name says "output".
 */

export const SPEED_OPTIONS = [0.5, 1, 2, 4] as const;
export type Speed = (typeof SPEED_OPTIONS)[number];

/** Shortest clip we allow after trimming, in source milliseconds. */
export const MIN_TRIM_LENGTH_MS = 500;

export interface Trim {
  startMs: number;
  endMs: number;
}

export type TrimIssue = 'trim.notFinite' | 'trim.negativeStart' | 'trim.pastEnd' | 'trim.tooShort';

export function isSpeed(value: number): value is Speed {
  return (SPEED_OPTIONS as readonly number[]).includes(value);
}

export function fullTrim(durationMs: number): Trim {
  return { startMs: 0, endMs: Math.max(0, Math.round(durationMs)) };
}

export function trimLengthMs(trim: Trim): number {
  return trim.endMs - trim.startMs;
}

export function validateTrim(trim: Trim, durationMs: number): TrimIssue[] {
  if (!Number.isFinite(trim.startMs) || !Number.isFinite(trim.endMs)) {
    return ['trim.notFinite'];
  }
  const issues: TrimIssue[] = [];
  if (trim.startMs < 0) {
    issues.push('trim.negativeStart');
  }
  if (trim.endMs > durationMs) {
    issues.push('trim.pastEnd');
  }
  if (trimLengthMs(trim) < MIN_TRIM_LENGTH_MS) {
    issues.push('trim.tooShort');
  }
  return issues;
}

/**
 * Brings a trim inside [0, duration] with at least MIN_TRIM_LENGTH_MS,
 * moving the handle that was not just dragged as little as possible.
 */
export function clampTrim(trim: Trim, durationMs: number): Trim {
  const duration = Math.max(0, Math.round(durationMs));
  if (duration <= MIN_TRIM_LENGTH_MS) {
    return fullTrim(duration);
  }
  // Start is capped so that start + MIN always fits inside the clip.
  const start = Math.round(Math.min(Math.max(trim.startMs, 0), duration - MIN_TRIM_LENGTH_MS));
  const end = Math.round(Math.min(Math.max(trim.endMs, 0), duration));
  return { startMs: start, endMs: Math.max(end, start + MIN_TRIM_LENGTH_MS) };
}

/** Length of the exported clip: trimmed length divided by speed. */
export function outputDurationMs(trim: Trim, speed: number): number {
  if (!(speed > 0)) {
    throw new Error(`Invalid speed ${speed}`);
  }
  return Math.round(trimLengthMs(trim) / speed);
}

/** Maps a source timestamp to the exported clip's timeline. */
export function sourceToOutputMs(sourceMs: number, trim: Trim, speed: number): number {
  return Math.round((sourceMs - trim.startMs) / speed);
}

/** Maps an exported-clip timestamp back to the source timeline. */
export function outputToSourceMs(outputMs: number, trim: Trim, speed: number): number {
  return Math.round(trim.startMs + outputMs * speed);
}

/**
 * Shortens the trim end so the output fits `maxOutputMs` (e.g. a platform's
 * maximum length). Returns the trim unchanged when it already fits.
 */
export function fitTrimToMaxOutput(trim: Trim, speed: number, maxOutputMs: number): Trim {
  if (outputDurationMs(trim, speed) <= maxOutputMs) {
    return trim;
  }
  return { startMs: trim.startMs, endMs: trim.startMs + Math.floor(maxOutputMs * speed) };
}

/** Formats milliseconds as m:ss or h:mm:ss for timers and labels. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${ss}`;
  }
  return `${minutes}:${ss}`;
}
