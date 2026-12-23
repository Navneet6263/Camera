/**
 * Pro (Camera2) capture: the contract with modules/pro-camera and the rules
 * that turn the user's choices into the settings the native camera applies.
 * Native code reports what the sensor can do and applies exactly what it is given.
 */
import type { VideoCodec } from '../engine/contract';
import type { Size } from '../presets';
import { RESOLUTIONS, type ResolutionId } from './formats';
import type { Range, WhiteBalancePreset } from './manual';

export type AwbMode =
  | 'auto'
  | 'incandescent'
  | 'fluorescent'
  | 'warm-fluorescent'
  | 'daylight'
  | 'cloudy-daylight'
  | 'twilight'
  | 'shade';

export type HardwareLevel = 'legacy' | 'limited' | 'full' | 'level3' | 'external';

/** One camera as the native module reports it. */
export interface ProCameraInfo {
  id: string;
  facing: 'back' | 'front' | 'external';
  hardwareLevel: HardwareLevel;
  /** MANUAL_SENSOR capability: ISO and exposure time can be set directly. */
  manualSensor: boolean;
  isoRange: Range;
  /** Exposure time range in nanoseconds. */
  exposureNsRange: Range;
  /** Closest focus in diopters (1/metres); 0 means fixed focus. */
  minFocusDiopters: number;
  focalLengthsMm: number[];
  sensorWidthMm: number;
  sensorHeightMm: number;
  awbModes: AwbMode[];
  /** Exposure compensation in steps of `step` EV. */
  aeCompensation: { min: number; max: number; step: number };
  fpsRanges: Range[];
  /** Recordable sizes, in sensor (landscape) orientation. */
  videoSizes: Size[];
  zoomRatio: Range;
  videoStabilization: boolean;
  torch: boolean;
  /** Clockwise degrees the sensor image is rotated from the device's natural orientation. */
  sensorOrientation: number;
}

/** Applied as a whole on every change; flat so it maps 1:1 to a native record. */
export interface ProSettings {
  exposureMode: 'auto' | 'manual';
  iso: number;
  exposureNs: number;
  /** Exposure compensation in device steps (auto exposure only). */
  aeCompensationSteps: number;
  aeLocked: boolean;
  focusMode: 'auto' | 'manual';
  focusDiopters: number;
  awbMode: AwbMode;
  awbLocked: boolean;
  zoomRatio: number;
  torch: boolean;
  stabilization: boolean;
  fpsMin: number;
  fpsMax: number;
}

export interface ProVideoSpec {
  /** Sensor-orientation size, e.g. 3840x2160. */
  width: number;
  height: number;
  fps: number;
  codec: VideoCodec;
  videoBitrate: number;
  audio: boolean;
  audioBitrate: number;
  audioSampleRate: number;
}

/** Live values from the camera, for the HUD. */
export interface ProStats {
  iso: number;
  exposureNs: number;
  focusDiopters: number;
  /** Peak audio level since the last report, 0..1; -1 when not recording. */
  audioPeak: number;
}

/** Diagonal of a 36 x 24 mm frame, the reference for "equivalent" focal lengths. */
const FULL_FRAME_DIAGONAL_MM = Math.hypot(36, 24);

/** 35 mm equivalent focal length, the number photographers compare lenses by. */
export function equivalentFocalLength(cam: ProCameraInfo): number | null {
  const focal = cam.focalLengthsMm[0];
  const diagonal = Math.hypot(cam.sensorWidthMm, cam.sensorHeightMm);
  if (!focal || !(diagonal > 0)) return null;
  return Math.round((focal * FULL_FRAME_DIAGONAL_MM) / diagonal);
}

/**
 * Back cameras the Pro mode can drive (any level above LEGACY), widest lens first.
 * Manual ISO / shutter are offered only where `manualSensor` is true.
 */
export function proLenses(cameras: readonly ProCameraInfo[]): ProCameraInfo[] {
  return cameras
    .filter((c) => c.facing === 'back' && c.hardwareLevel !== 'legacy')
    .map((c) => ({ c, focal: equivalentFocalLength(c) ?? 0 }))
    .sort((a, b) => a.focal - b.focal)
    .map(({ c }) => c);
}

/** Frame rates with a fixed (min = max) range, the only kind that gives steady video. */
export function proFrameRates(ranges: readonly Range[]): number[] {
  const fixed = ranges.filter((r) => r.min === r.max && r.max > 0).map((r) => r.max);
  return [...new Set(fixed)].sort((a, b) => a - b);
}

/** The fixed range for `fps`, else the range ending at `fps` with the highest minimum. */
export function pickFpsRange(ranges: readonly Range[], fps: number): Range | null {
  let best: Range | null = null;
  for (const r of ranges) {
    if (r.max !== fps) continue;
    if (!best || r.min > best.min) best = r;
  }
  return best;
}

/** Recordable resolutions, matched on both sides. */
export function proResolutions(sizes: readonly Size[]): ResolutionId[] {
  return (Object.keys(RESOLUTIONS) as ResolutionId[]).filter((id) =>
    sizes.some((s) => s.width === RESOLUTIONS[id].width && s.height === RESOLUTIONS[id].height),
  );
}

/** Nanoseconds per frame at a frame rate; exposure can never be longer. */
export function frameDurationNs(fps: number): number {
  return Math.round(1e9 / fps);
}

/** Shutter angle in degrees, as cinema cameras show it (180° = half the frame time). */
export function shutterAngle(exposureNs: number, fps: number): number {
  return Math.round((exposureNs / 1e9) * fps * 360 * 10) / 10;
}

/** Exposure time for a shutter angle at a frame rate, clamped to the sensor range. */
export function exposureForAngle(angle: number, fps: number, range: Range): number {
  const ns = (angle / 360) * frameDurationNs(fps);
  return Math.round(Math.min(range.max, frameDurationNs(fps), Math.max(range.min, ns)));
}

/** Shutter angles cinema cameras commonly offer. */
export const SHUTTER_ANGLES = [45, 90, 144, 172.8, 180, 270, 360] as const;

/** EV to device compensation steps, clamped to the device range. */
export function evToCompensationSteps(ev: number, comp: ProCameraInfo['aeCompensation']): number {
  if (!(comp.step > 0)) return 0;
  return Math.min(comp.max, Math.max(comp.min, Math.round(ev / comp.step)));
}

/** Focus distance in metres; Infinity at 0 diopters. */
export function diopterToMeters(diopters: number): number {
  return diopters > 0 ? 1 / diopters : Infinity;
}

/** "∞", "1.5 m" or "35 cm". */
export function formatFocusDistance(diopters: number): string {
  const m = diopterToMeters(diopters);
  if (!Number.isFinite(m)) return '∞';
  return m >= 1 ? `${Math.round(m * 10) / 10} m` : `${Math.round(m * 100)} cm`;
}

const PRESET_AWB: Readonly<Record<WhiteBalancePreset, AwbMode>> = {
  tungsten: 'incandescent',
  fluorescent: 'fluorescent',
  daylight: 'daylight',
  cloudy: 'cloudy-daylight',
  shade: 'shade',
};

/** White-balance presets this camera supports, in a fixed order. */
export function availableWbPresets(modes: readonly AwbMode[]): WhiteBalancePreset[] {
  return (Object.keys(PRESET_AWB) as WhiteBalancePreset[]).filter((p) =>
    modes.includes(PRESET_AWB[p]),
  );
}

export function awbModeFor(preset: WhiteBalancePreset | 'auto'): AwbMode {
  return preset === 'auto' ? 'auto' : PRESET_AWB[preset];
}

/** Starting settings for a camera: everything automatic, at the given frame rate. */
export function defaultProSettings(cam: ProCameraInfo, fps: number): ProSettings {
  const range = pickFpsRange(cam.fpsRanges, fps) ?? cam.fpsRanges[0] ?? { min: fps, max: fps };
  return {
    exposureMode: 'auto',
    iso: cam.isoRange.min,
    exposureNs: exposureForAngle(180, fps, cam.exposureNsRange),
    aeCompensationSteps: 0,
    aeLocked: false,
    focusMode: 'auto',
    focusDiopters: 0,
    awbMode: 'auto',
    awbLocked: false,
    zoomRatio: Math.max(1, cam.zoomRatio.min),
    torch: false,
    stabilization: cam.videoStabilization,
    fpsMin: range.min,
    fpsMax: range.max,
  };
}

/**
 * Rotation to store in the file so players show it upright. `deviceDegrees` is how
 * far the phone is turned clockwise from portrait (0, 90, 180, 270).
 */
export function recordingRotation(
  sensorOrientation: number,
  deviceDegrees: number,
  front = false,
): number {
  const turn = front ? -deviceDegrees : deviceDegrees;
  return (((sensorOrientation + turn) % 360) + 360) % 360;
}

/** Must be this close (degrees) to a new orientation before it switches, so it does not flicker. */
export const ROTATION_HYSTERESIS_DEGREES = 30;

/**
 * Clockwise rotation of the phone from portrait (0, 90, 180, 270) from the gravity
 * vector in g (expo-sensors convention: upright portrait reads x 0, y -1).
 * Keeps `previous` until the phone is clearly in another orientation.
 */
export function deviceRotation(x: number, y: number, previous: number): number {
  if (x === 0 && y === 0) return previous;
  const angle = ((((Math.atan2(-x, -y) * 180) / Math.PI) % 360) + 360) % 360;
  const nearest = (Math.round(angle / 90) * 90) % 360;
  if (nearest === previous) return previous;
  const diff = Math.abs(((angle - nearest + 540) % 360) - 180);
  return diff <= ROTATION_HYSTERESIS_DEGREES ? nearest : previous;
}

/** Focus distances offered as quick stops, in metres (∞ first). */
export const FOCUS_STOPS_M = [Infinity, 5, 3, 2, 1, 0.5, 0.3, 0.2, 0.1] as const;

/** Focus stops this lens can reach, as diopters (0 = infinity). Empty for fixed focus. */
export function focusStops(minFocusDiopters: number): number[] {
  if (!(minFocusDiopters > 0)) return [];
  return FOCUS_STOPS_M.map((m) => (Number.isFinite(m) ? 1 / m : 0)).filter(
    (d) => d <= minFocusDiopters + 1e-9,
  );
}

/** Cinema timecode HH:MM:SS:FF for an elapsed time at a frame rate. */
export function formatTimecode(ms: number, fps: number): string {
  const safe = Math.max(0, ms);
  const totalSeconds = Math.floor(safe / 1000);
  const frames = fps > 0 ? Math.floor(((safe % 1000) / 1000) * fps) : 0;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}:${pad(
    totalSeconds % 60,
  )}:${pad(frames)}`;
}
