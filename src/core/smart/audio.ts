/**
 * Audio-driven automation: silence detection, silence trimming and natural
 * cut points. Input is a loudness envelope (dBFS per window) that the native
 * engine measures from the master's audio track.
 */
import type { LoudnessEnvelope } from '../engine/contract';
import type { Trim } from '../timeline';

export interface SilenceOptions {
  /** Windows quieter than this are silent. */
  thresholdDb: number;
  /** Shorter quiet gaps are normal speech pauses, not silence. */
  minSilenceMs: number;
  /** Audio kept on each side of a removed silence so words are not clipped. */
  padMs: number;
}

/**
 * Defaults tuned for a voice recorded close to the phone. The user can change
 * them; they are starting points, not platform numbers.
 */
export const DEFAULT_SILENCE_OPTIONS: SilenceOptions = {
  thresholdDb: -40,
  minSilenceMs: 700,
  padMs: 150,
};

/** Loudness window requested from the native engine; fine enough for 700 ms pauses. */
export const ENVELOPE_WINDOW_MS = 50;

export interface TimeRange {
  startMs: number;
  endMs: number;
}

export function envelopeDurationMs(env: LoudnessEnvelope): number {
  return env.levelsDb.length * env.windowMs;
}

/** Silent ranges at least `minSilenceMs` long. */
export function detectSilences(
  env: LoudnessEnvelope,
  options: SilenceOptions = DEFAULT_SILENCE_OPTIONS,
): TimeRange[] {
  if (env.windowMs <= 0) throw new Error('windowMs must be positive');
  const ranges: TimeRange[] = [];
  let runStart: number | null = null;
  const close = (endIndex: number) => {
    if (runStart === null) return;
    const startMs = runStart * env.windowMs;
    const endMs = endIndex * env.windowMs;
    if (endMs - startMs >= options.minSilenceMs) ranges.push({ startMs, endMs });
    runStart = null;
  };
  env.levelsDb.forEach((db, i) => {
    if (db < options.thresholdDb) {
      if (runStart === null) runStart = i;
    } else {
      close(i);
    }
  });
  close(env.levelsDb.length);
  return ranges;
}

/**
 * Parts of [0, duration] to keep after removing silences. `padMs` of silence
 * is kept on each side that touches speech; a side that touches the start or
 * end of the clip has no speech, so it is cut completely.
 */
export function keepSegments(
  durationMs: number,
  silences: readonly TimeRange[],
  padMs: number,
): TimeRange[] {
  const keep: TimeRange[] = [];
  let cursor = 0;
  for (const s of silences) {
    const cutStart = s.startMs === 0 ? 0 : s.startMs + padMs;
    const cutEnd = s.endMs >= durationMs ? durationMs : s.endMs - padMs;
    if (cutEnd <= cutStart) continue;
    if (cutStart > cursor) keep.push({ startMs: cursor, endMs: cutStart });
    cursor = Math.max(cursor, cutEnd);
  }
  if (cursor < durationMs) keep.push({ startMs: cursor, endMs: durationMs });
  return keep;
}

export function totalMs(ranges: readonly TimeRange[]): number {
  return ranges.reduce((sum, r) => sum + (r.endMs - r.startMs), 0);
}

/** Middle of each silence: the most natural places to cut. */
export function cutHints(silences: readonly TimeRange[]): number[] {
  return silences.map((s) => Math.round((s.startMs + s.endMs) / 2));
}

/** Restricts ranges to a trim window. */
export function clipToTrim(ranges: readonly TimeRange[], trim: Trim): TimeRange[] {
  return ranges
    .map((r) => ({
      startMs: Math.max(r.startMs, trim.startMs),
      endMs: Math.min(r.endMs, trim.endMs),
    }))
    .filter((r) => r.endMs > r.startMs);
}

/**
 * Sounds shorter than this at the edges of a take are treated as handling noise
 * (putting the phone down, picking it up), not as the take itself. Engineering
 * starting point, not a measured constant; the user can still drag the trim.
 */
export const MIN_TAKE_SOUND_MS = 500;

/**
 * Where the real take is: from the first to the last sustained sound, with
 * `padMs` kept around it. Cuts the quiet walk to the spot after starting the
 * recording and the walk back to the phone before stopping. Null when the clip
 * has no sustained sound, so nothing is cut.
 */
export function takeBounds(
  env: LoudnessEnvelope,
  durationMs: number,
  options: SilenceOptions = DEFAULT_SILENCE_OPTIONS,
  minSoundMs = MIN_TAKE_SOUND_MS,
): TimeRange | null {
  const total = Math.min(durationMs, envelopeDurationMs(env));
  const sounds = keepSegments(total, detectSilences(env, options), 0).filter(
    (r) => r.endMs - r.startMs >= minSoundMs,
  );
  const first = sounds[0];
  const last = sounds[sounds.length - 1];
  if (!first || !last) return null;
  return {
    startMs: Math.max(0, first.startMs - options.padMs),
    endMs: Math.min(durationMs, last.endMs + options.padMs),
  };
}
