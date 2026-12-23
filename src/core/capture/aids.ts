/**
 * Shooting aids: horizon level, teleprompter scrolling and the countdown timer.
 */

/**
 * Roll angle in degrees from the gravity vector on the screen plane
 * (accelerometer x, y in g). 0 means the long edge is level; the result is
 * measured against the nearest upright or sideways orientation, in -45..45.
 */
export function rollDegrees(x: number, y: number): number {
  if (x === 0 && y === 0) return 0;
  const angle = (Math.atan2(x, y) * 180) / Math.PI;
  const nearest = Math.round(angle / 90) * 90;
  const roll = angle - nearest;
  return Math.abs(roll) < 1e-9 ? 0 : roll;
}

/** Within this many degrees the level indicator turns "level". */
export const LEVEL_TOLERANCE_DEGREES = 1;

export function isLevel(roll: number, tolerance = LEVEL_TOLERANCE_DEGREES): boolean {
  return Math.abs(roll) <= tolerance;
}

/** Low-pass filter for sensor jitter: alpha 0..1, higher follows faster. */
export function smoothValue(previous: number, next: number, alpha: number): number {
  return previous + (next - previous) * alpha;
}

export const TELEPROMPTER_SPEEDS = [20, 35, 50, 70, 95] as const;

/** Scroll offset in pixels after `elapsedMs` at `pxPerSecond`, capped at `maxOffset`. */
export function teleprompterOffset(
  elapsedMs: number,
  pxPerSecond: number,
  maxOffset: number,
): number {
  const offset = (Math.max(0, elapsedMs) * pxPerSecond) / 1000;
  return Math.min(Math.max(0, maxOffset), offset);
}

export function wordCount(text: string): number {
  const words = text.trim().split(/\s+/u);
  return words[0] === '' ? 0 : words.length;
}

/** Reading time for a script at the user's chosen words-per-minute. */
export function readingTimeMs(text: string, wordsPerMinute: number): number {
  if (wordsPerMinute <= 0) return 0;
  return Math.round((wordCount(text) / wordsPerMinute) * 60_000);
}

/** 30 and 60 s give time to walk to your spot when you film yourself alone. */
export const TIMER_OPTIONS = [0, 3, 10, 30, 60] as const;
export type TimerSeconds = (typeof TIMER_OPTIONS)[number];

/** Whole seconds left in a countdown, never negative. */
export function countdownRemaining(totalSeconds: number, elapsedMs: number): number {
  return Math.max(0, Math.ceil(totalSeconds - elapsedMs / 1000));
}
