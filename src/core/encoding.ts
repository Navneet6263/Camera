/**
 * Codec, bitrate and frame-rate decisions for an export. Native code receives
 * the result and never picks these itself.
 */
import type { CodecCapability, EncoderCapabilities, VideoCodec } from './engine/contract';
import type { PlatformPreset, Size } from './presets';
import { REFERENCE_AUDIO, REFERENCE_BITRATES } from './presets';

/**
 * Engineering heuristic (not a platform number): HEVC reaches similar quality
 * at a lower bitrate than H.264. Used only to size HEVC exports; never shown in UI.
 */
export const HEVC_BITRATE_FACTOR = 0.7;

/** Frame rate used when the source does not report one. */
export const DEFAULT_FRAME_RATE = 30;

/** Rates above this use the "high frame rate" column of the reference table. */
const STANDARD_FPS_LIMIT = 30;

/** Bitrates are rounded to this step. */
const BITRATE_STEP = 1000;

function supports(cap: CodecCapability | undefined, size: Size): boolean {
  if (!cap) {
    return false;
  }
  // Encoders may support the rotated orientation; accept either.
  const fits = (w: number, h: number) => w <= cap.maxWidth && h <= cap.maxHeight;
  return fits(size.width, size.height) || fits(size.height, size.width);
}

export interface CodecChoice {
  codec: VideoCodec;
  /** Why HEVC was not used, for logs and the "export details" panel. */
  reason: 'hevc-preferred' | 'hevc-disabled' | 'hevc-not-listed' | 'hevc-unsupported' | 'fallback';
}

/**
 * HEVC when the user prefers it, the platform does not exclude it and the
 * device has a hardware HEVC encoder for the size; otherwise H.264.
 * Returns null when no encoder can produce the size.
 */
export function chooseCodec(
  preset: PlatformPreset,
  caps: EncoderCapabilities,
  size: Size,
  preferHevc: boolean,
): CodecChoice | null {
  const hevc = caps.codecs.find((c) => c.codec === 'hevc');
  const h264 = caps.codecs.find((c) => c.codec === 'h264');
  const hevcUsable = hevc?.hardwareAccelerated === true && supports(hevc, size);

  if (preferHevc && preset.hevc !== 'not-listed' && hevcUsable) {
    return { codec: 'hevc', reason: 'hevc-preferred' };
  }
  // HEVC was not chosen above; record why.
  let reason: CodecChoice['reason'] = 'hevc-unsupported';
  if (!preferHevc) {
    reason = 'hevc-disabled';
  } else if (preset.hevc === 'not-listed') {
    reason = 'hevc-not-listed';
  }
  if (supports(h264, size)) {
    return { codec: 'h264', reason };
  }
  // Last resort: the platform allows HEVC and only a software HEVC encoder fits.
  if (preset.hevc !== 'not-listed' && supports(hevc, size)) {
    return { codec: 'hevc', reason: 'fallback' };
  }
  return null;
}

interface RefRow {
  pixels: number;
  bitrate: number;
}

/** Pixel count of the 16:9 frame each reference row describes. */
function referencePixels(height: number): number {
  return Math.round((height * 16) / 9) * height;
}

/**
 * Reference (H.264) bitrate for a pixel count, interpolated linearly between
 * the rows of the YouTube recommended-bitrate table and scaled linearly beyond it.
 */
export function referenceBitrate(
  pixels: number,
  highFps: boolean,
  table: typeof REFERENCE_BITRATES = REFERENCE_BITRATES,
): number {
  const rows = [...table]
    .map((r) => ({
      pixels: referencePixels(r.height),
      bitrate: highFps ? r.highFps : r.standardFps,
    }))
    .sort((a, b) => a.pixels - b.pixels);
  const smallest = rows[0];
  const largest = rows[rows.length - 1];
  if (!smallest || !largest) {
    throw new Error('Reference bitrate table is empty');
  }
  if (pixels <= smallest.pixels) {
    return (smallest.bitrate * pixels) / smallest.pixels;
  }
  if (pixels >= largest.pixels) {
    return (largest.bitrate * pixels) / largest.pixels;
  }
  // Strictly between the smallest and largest rows, so 1 <= upper < rows.length.
  const upper = rows.findIndex((r) => pixels <= r.pixels);
  const lo = rows[upper - 1] as RefRow;
  const hi = rows[upper] as RefRow;
  const t = (pixels - lo.pixels) / (hi.pixels - lo.pixels);
  return lo.bitrate + t * (hi.bitrate - lo.bitrate);
}

export function videoBitrate(
  size: Size,
  frameRate: number,
  codec: VideoCodec,
  preset: PlatformPreset,
): number {
  const base = referenceBitrate(size.width * size.height, frameRate > STANDARD_FPS_LIMIT);
  const scaled = codec === 'hevc' ? base * HEVC_BITRATE_FACTOR : base;
  const capped = preset.maxVideoBitrate ? Math.min(scaled, preset.maxVideoBitrate) : scaled;
  return Math.round(capped / BITRATE_STEP) * BITRATE_STEP;
}

/**
 * Output frame rate: the source rate (never invented), limited by the preset.
 * Speed changes retime frames, so the rate itself does not change with speed.
 */
export function outputFrameRate(sourceFrameRate: number, preset: PlatformPreset): number {
  const source = sourceFrameRate > 0 ? sourceFrameRate : DEFAULT_FRAME_RATE;
  return Math.min(Math.round(source), preset.maxFrameRate);
}

export function audioSettings(): { bitrate: number; sampleRate: number } {
  return { bitrate: REFERENCE_AUDIO.bitrate, sampleRate: REFERENCE_AUDIO.sampleRate };
}

/** Estimated file size in bytes for a duration at the given bitrates. */
export function estimateFileSizeBytes(
  durationMs: number,
  videoBitrateBps: number,
  audioBitrateBps: number,
): number {
  return Math.round(((videoBitrateBps + audioBitrateBps) * durationMs) / 8000);
}
