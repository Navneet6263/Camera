/**
 * Recording format choices offered to the user, derived only from what the
 * device reports. Nothing is offered that the device did not list.
 */
import type { ThermalState } from '../engine/contract';
import { HEVC_BITRATE_FACTOR, referenceBitrate } from '../encoding';
import type { Size } from '../presets';

export type ResolutionId = '8k' | '4k' | '1080p' | '720p';

export const RESOLUTIONS: Readonly<Record<ResolutionId, Size>> = {
  '8k': { width: 7680, height: 4320 },
  '4k': { width: 3840, height: 2160 },
  '1080p': { width: 1920, height: 1080 },
  '720p': { width: 1280, height: 720 },
};

/** Largest first. */
export const RESOLUTION_ORDER: readonly ResolutionId[] = ['8k', '4k', '1080p', '720p'];

export const FPS_CANDIDATES = [24, 25, 30, 60, 120, 240] as const;

export type DynamicRangeId = 'sdr' | 'hlg' | 'dolby-vision' | 'log';

export interface DynamicRangeInfo {
  bitDepth: string;
  colorSpace: string;
}

export interface FpsRange {
  min: number;
  max: number;
}

const longSide = (s: Size) => Math.max(s.width, s.height);
const shortSide = (s: Size) => Math.min(s.width, s.height);

/** Resolutions with at least one supported size that covers them (either orientation). */
export function availableResolutions(supported: readonly Size[]): ResolutionId[] {
  return RESOLUTION_ORDER.filter((id) => {
    const target = RESOLUTIONS[id];
    return supported.some(
      (s) => longSide(s) >= longSide(target) && shortSide(s) >= shortSide(target),
    );
  });
}

export function availableFps(ranges: readonly FpsRange[]): number[] {
  return FPS_CANDIDATES.filter((fps) => ranges.some((r) => r.min <= fps && fps <= r.max));
}

/** Maps reported dynamic ranges to the choices we offer. SDR is always offered. */
export function availableDynamicRanges(ranges: readonly DynamicRangeInfo[]): DynamicRangeId[] {
  const result: DynamicRangeId[] = ['sdr'];
  const has = (pred: (r: DynamicRangeInfo) => boolean) => ranges.some(pred);
  if (has((r) => r.bitDepth === 'hdr-10-bit' && r.colorSpace === 'hlg-bt2020')) result.push('hlg');
  if (has((r) => r.colorSpace === 'dolby-vision')) result.push('dolby-vision');
  if (has((r) => r.colorSpace === 'apple-log' || r.colorSpace === 'apple-log-2')) {
    result.push('log');
  }
  return result;
}

/** Picks the preferred value if available, else the closest lower one, else the first. */
export function pickResolution(
  available: readonly ResolutionId[],
  wanted: ResolutionId,
): ResolutionId | null {
  if (available.includes(wanted)) return wanted;
  const lower = RESOLUTION_ORDER.slice(RESOLUTION_ORDER.indexOf(wanted)).find((r) =>
    available.includes(r),
  );
  return lower ?? available[0] ?? null;
}

export function pickFps(available: readonly number[], wanted: number): number | null {
  if (available.includes(wanted)) return wanted;
  const lower = [...available].filter((f) => f < wanted).sort((a, b) => b - a)[0];
  return lower ?? available[0] ?? null;
}

/**
 * Engineering heuristic: the master is recorded at twice the YouTube upload
 * reference bitrate because platform exports crop into it (a 9:16 crop of a
 * 16:9 master keeps about a third of the pixels).
 */
export const MASTER_BITRATE_FACTOR = 2;

/** Target bitrate we ask the camera encoder for, in bits/s. */
export function masterBitrate(resolution: ResolutionId, fps: number, hevc: boolean): number {
  const size = RESOLUTIONS[resolution];
  const base = referenceBitrate(size.width * size.height, fps > 30) * MASTER_BITRATE_FACTOR;
  const scaled = hevc ? base * HEVC_BITRATE_FACTOR : base;
  return Math.round(scaled / 100_000) * 100_000;
}

/** Space kept free so the phone and the export queue keep working. */
export const STORAGE_RESERVE_BYTES = 500 * 1000 * 1000;

/** Milliseconds of recording that fit in free storage at a bitrate (video + audio). */
export function remainingRecordingMs(freeBytes: number, bitsPerSecond: number): number {
  const usable = freeBytes - STORAGE_RESERVE_BYTES;
  if (usable <= 0 || bitsPerSecond <= 0) return 0;
  return Math.floor((usable * 8 * 1000) / bitsPerSecond);
}

/** Below this, warn before recording starts. */
export const LOW_STORAGE_WARNING_MS = 5 * 60 * 1000;

export type ThermalAdvice = 'none' | 'suggest-1080p' | 'stop-soon';

export function thermalAdvice(state: ThermalState, resolution: ResolutionId): ThermalAdvice {
  if (state === 'critical') return 'stop-soon';
  const above1080 = resolution === '4k' || resolution === '8k';
  if (state === 'serious' && above1080) return 'suggest-1080p';
  return 'none';
}
