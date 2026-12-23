/**
 * Manual exposure, focus and white balance helpers for the "Pro" controls.
 * Ranges always come from the device; these helpers only snap and format.
 */

/** Common shutter speeds in seconds (1/x). */
export const SHUTTER_STOPS = [
  1 / 24,
  1 / 30,
  1 / 48,
  1 / 50,
  1 / 60,
  1 / 100,
  1 / 120,
  1 / 250,
  1 / 500,
  1 / 1000,
  1 / 2000,
  1 / 4000,
  1 / 8000,
] as const;

export const ISO_STOPS = [50, 64, 100, 125, 200, 400, 800, 1600, 3200, 6400, 12800] as const;

/**
 * White balance presets in Kelvin. Conventional photography values; the
 * camera converts them to gains with its own colour model.
 */
export const WHITE_BALANCE_PRESETS = {
  tungsten: 3200,
  fluorescent: 4000,
  daylight: 5600,
  cloudy: 6500,
  shade: 7500,
} as const;
export type WhiteBalancePreset = keyof typeof WHITE_BALANCE_PRESETS;

export interface Range {
  min: number;
  max: number;
}

const clamp = (v: number, r: Range) => Math.min(r.max, Math.max(r.min, v));

export function shutterStopsWithin(range: Range): number[] {
  return SHUTTER_STOPS.filter((s) => s >= range.min && s <= range.max);
}

export function isoStopsWithin(range: Range): number[] {
  return ISO_STOPS.filter((s) => s >= range.min && s <= range.max);
}

/** "1/50" for fractions of a second, "2s" for longer exposures. */
export function formatShutter(seconds: number): string {
  if (!(seconds > 0)) return '–';
  if (seconds >= 1) return `${Math.round(seconds * 10) / 10}s`;
  return `1/${Math.round(1 / seconds)}`;
}

/**
 * 180° shutter rule used in film: exposure time = 1 / (2 × frame rate).
 * Gives natural motion blur. Snapped to the nearest stop the device supports.
 */
export function shutterFor180Degrees(fps: number, range: Range): number {
  const ideal = 1 / (2 * fps);
  const stops = shutterStopsWithin(range);
  if (stops.length === 0) return clamp(ideal, range);
  return stops.reduce((best, s) =>
    Math.abs(Math.log(s / ideal)) < Math.abs(Math.log(best / ideal)) ? s : best,
  );
}

/** The longest exposure a frame rate allows (one frame duration). */
export function maxShutterForFps(fps: number): number {
  return 1 / fps;
}

/** Snaps an exposure-compensation value to 1/3 EV steps inside the device range. */
export function snapExposureBias(value: number, range: Range): number {
  return clamp(Math.round(value * 3) / 3, range);
}

/** Manual focus slider: 0 = nearest, 1 = farthest; clamped and rounded to 0.01. */
export function snapLensPosition(value: number): number {
  return Math.round(clamp(value, { min: 0, max: 1 }) * 100) / 100;
}
