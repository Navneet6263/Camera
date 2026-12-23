import type { EncoderCapabilities } from '../engine/contract';
import {
  audioSettings,
  chooseCodec,
  DEFAULT_FRAME_RATE,
  estimateFileSizeBytes,
  HEVC_BITRATE_FACTOR,
  outputFrameRate,
  referenceBitrate,
  videoBitrate,
} from '../encoding';
import { getPreset } from '../presets';

const FULL: EncoderCapabilities = {
  codecs: [
    { codec: 'hevc', hardwareAccelerated: true, maxWidth: 3840, maxHeight: 2160 },
    { codec: 'h264', hardwareAccelerated: true, maxWidth: 3840, maxHeight: 2160 },
  ],
};
const H264_ONLY: EncoderCapabilities = {
  codecs: [{ codec: 'h264', hardwareAccelerated: true, maxWidth: 1920, maxHeight: 1080 }],
};
const SOFTWARE_HEVC: EncoderCapabilities = {
  codecs: [
    { codec: 'hevc', hardwareAccelerated: false, maxWidth: 3840, maxHeight: 2160 },
    { codec: 'h264', hardwareAccelerated: true, maxWidth: 1920, maxHeight: 1080 },
  ],
};

const reel = getPreset('instagram-reel');
const youtube = getPreset('youtube');
const linkedin = getPreset('linkedin-landscape');
const PORTRAIT_1080 = { width: 1080, height: 1920 };
const UHD = { width: 3840, height: 2160 };

describe('chooseCodec', () => {
  it('prefers hardware HEVC when allowed', () => {
    expect(chooseCodec(reel, FULL, PORTRAIT_1080, true)).toEqual({
      codec: 'hevc',
      reason: 'hevc-preferred',
    });
  });

  it('uses H.264 when the user turns HEVC off', () => {
    expect(chooseCodec(reel, FULL, PORTRAIT_1080, false)?.reason).toBe('hevc-disabled');
  });

  it('uses H.264 when the platform does not list HEVC', () => {
    expect(chooseCodec(linkedin, FULL, { width: 1920, height: 1080 }, true)).toEqual({
      codec: 'h264',
      reason: 'hevc-not-listed',
    });
  });

  it('uses H.264 when HEVC is missing or software only', () => {
    expect(chooseCodec(reel, H264_ONLY, PORTRAIT_1080, true)?.reason).toBe('hevc-unsupported');
    expect(chooseCodec(reel, SOFTWARE_HEVC, PORTRAIT_1080, true)?.codec).toBe('h264');
  });

  it('accepts encoders that only list the rotated orientation', () => {
    expect(chooseCodec(reel, H264_ONLY, PORTRAIT_1080, false)?.codec).toBe('h264');
  });

  it('falls back to software HEVC when H.264 cannot reach the size', () => {
    expect(chooseCodec(youtube, SOFTWARE_HEVC, UHD, true)).toEqual({
      codec: 'hevc',
      reason: 'fallback',
    });
  });

  it('returns null when nothing can encode the size', () => {
    expect(chooseCodec(youtube, H264_ONLY, UHD, true)).toBeNull();
    expect(chooseCodec(linkedin, SOFTWARE_HEVC, UHD, true)).toBeNull();
    expect(chooseCodec(reel, { codecs: [] }, PORTRAIT_1080, true)).toBeNull();
  });
});

describe('bitrate', () => {
  const MBPS = 1_000_000;
  const px = (w: number, h: number) => w * h;

  it('matches the YouTube table on its rows', () => {
    expect(referenceBitrate(px(1920, 1080), false)).toBe(8 * MBPS);
    expect(referenceBitrate(px(1920, 1080), true)).toBe(12 * MBPS);
    expect(referenceBitrate(px(3840, 2160), false)).toBe(35 * MBPS);
    expect(referenceBitrate(px(1280, 720), false)).toBe(5 * MBPS);
  });

  it('interpolates between rows and scales outside them', () => {
    const mid = referenceBitrate(px(1080, 1350), false);
    expect(mid).toBeGreaterThan(5 * MBPS);
    expect(mid).toBeLessThan(8 * MBPS);
    expect(referenceBitrate(px(640, 360), false)).toBeCloseTo(1.25 * MBPS, -3);
    expect(referenceBitrate(px(7680, 4320), false)).toBeCloseTo(140 * MBPS, -3);
  });

  it('rejects an empty reference table', () => {
    expect(() => referenceBitrate(1, false, [])).toThrow('table is empty');
  });

  it('applies the HEVC factor and rounds', () => {
    const h264 = videoBitrate(PORTRAIT_1080, 30, 'h264', reel);
    const hevc = videoBitrate(PORTRAIT_1080, 30, 'hevc', reel);
    expect(h264).toBe(8 * MBPS);
    expect(hevc).toBe(8 * MBPS * HEVC_BITRATE_FACTOR);
    expect(hevc % 1000).toBe(0);
  });

  it('uses the high-frame-rate column above 30 fps', () => {
    expect(videoBitrate(PORTRAIT_1080, 60, 'h264', reel)).toBe(12 * MBPS);
  });

  it('caps at the platform maximum', () => {
    const capped = videoBitrate({ width: 1920, height: 1080 }, 60, 'h264', {
      ...linkedin,
      maxVideoBitrate: 10 * MBPS,
    });
    expect(capped).toBe(10 * MBPS);
  });
});

describe('frame rate, audio and size estimate', () => {
  it('keeps the source rate within the preset limit', () => {
    expect(outputFrameRate(29.97, reel)).toBe(30);
    expect(outputFrameRate(120, reel)).toBe(60);
    expect(outputFrameRate(0, reel)).toBe(DEFAULT_FRAME_RATE);
  });

  it('uses the reference audio settings', () => {
    expect(audioSettings()).toEqual({ bitrate: 384_000, sampleRate: 48_000 });
  });

  it('estimates file size from bitrates', () => {
    expect(estimateFileSizeBytes(10_000, 8_000_000, 384_000)).toBe(10_480_000);
  });
});
