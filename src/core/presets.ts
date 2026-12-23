/**
 * Output presets per platform. Editable: every export size, frame-rate limit
 * and bitrate cap comes from here; native code never hard-codes sizes.
 *
 * Sources were read on 2026-12-23. Where an official page could not be read,
 * the preset says so in `verification` and keeps the value from the product
 * spec, so nothing is presented as official without a source.
 */
import type { VideoCodec } from './engine/contract';

export type PlatformId = 'instagram' | 'linkedin' | 'youtube';

export type PresetId =
  | 'instagram-reel'
  | 'instagram-feed'
  | 'linkedin-square'
  | 'linkedin-portrait'
  | 'linkedin-landscape'
  | 'youtube'
  | 'youtube-shorts';

export interface Size {
  width: number;
  height: number;
}

/** Whether the platform's official spec accepts HEVC uploads. */
export type HevcPolicy = 'accepted' | 'not-listed' | 'unverified';

export interface PlatformPreset {
  id: PresetId;
  platform: PlatformId;
  /** i18n key of the label shown to the user. */
  labelKey: string;
  /** Aspect ratio as width:height. */
  aspect: Size;
  /**
   * Allowed output sizes, largest first. Fixed presets have one size.
   * Ladder presets (YouTube) pick the largest size the master can fill.
   */
  sizes: readonly Size[];
  maxFrameRate: number;
  /** Upper bitrate limit in bits/s stated by the platform, if any. */
  maxVideoBitrate?: number;
  minDurationMs?: number;
  maxDurationMs?: number;
  maxFileSizeBytes?: number;
  /** Codecs the platform names. Encoding picks from these and device support. */
  hevc: HevcPolicy;
  fallbackCodec: VideoCodec;
  verification: 'official' | 'partial' | 'unverified';
  sources: readonly string[];
  /** Presets that share one screen in the UI (LinkedIn: user picks one). */
  group?: string;
}

const MB = 1000 * 1000;
const GB = 1000 * MB;
const MIN = 60 * 1000;

const YT_RES = 'https://support.google.com/youtube/answer/6375112';
const YT_ENCODING = 'https://support.google.com/youtube/answer/1722171';
const SHORTS_1 = 'https://support.google.com/youtube/answer/10059070';
const SHORTS_2 = 'https://support.google.com/youtube/answer/12779649';
const LI_ORGANIC = 'https://www.linkedin.com/help/linkedin/answer/a548372';
const LI_SPECS = 'https://www.linkedin.com/help/lms/answer/a424737';
// Meta's help and developer pages failed TLS verification from our fetcher on
// 2026-12-23. Re-check these before release and flip `verification`.
const IG_TODO =
  'https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/media';

/**
 * LinkedIn organic posts (a548372): 10–60 fps, 192 Kbps–30 Mbps,
 * 3 s (desktop) to 15 min, up to 5 GB. Codec H.264 per LinkedIn video specs (a424737).
 */
const LINKEDIN_COMMON = {
  platform: 'linkedin',
  maxFrameRate: 60,
  maxVideoBitrate: 30 * MB,
  minDurationMs: 3000,
  maxDurationMs: 15 * MIN,
  maxFileSizeBytes: 5 * GB,
  hevc: 'not-listed',
  fallbackCodec: 'h264',
  verification: 'official',
  sources: [LI_ORGANIC, LI_SPECS],
  group: 'linkedin',
} as const;

export const PRESETS: readonly PlatformPreset[] = [
  {
    id: 'instagram-reel',
    platform: 'instagram',
    labelKey: 'presets.instagramReel',
    aspect: { width: 9, height: 16 },
    sizes: [{ width: 1080, height: 1920 }],
    maxFrameRate: 60,
    hevc: 'unverified',
    fallbackCodec: 'h264',
    verification: 'unverified',
    sources: [IG_TODO],
  },
  {
    id: 'instagram-feed',
    platform: 'instagram',
    labelKey: 'presets.instagramFeed',
    aspect: { width: 4, height: 5 },
    sizes: [{ width: 1080, height: 1350 }],
    maxFrameRate: 60,
    hevc: 'unverified',
    fallbackCodec: 'h264',
    verification: 'unverified',
    sources: [IG_TODO],
  },
  {
    ...LINKEDIN_COMMON,
    id: 'linkedin-square',
    labelKey: 'presets.linkedinSquare',
    aspect: { width: 1, height: 1 },
    sizes: [{ width: 1080, height: 1080 }],
  },
  {
    ...LINKEDIN_COMMON,
    id: 'linkedin-portrait',
    labelKey: 'presets.linkedinPortrait',
    aspect: { width: 4, height: 5 },
    // a424737 lists 1080x1350 as the top of the 4:5 range.
    sizes: [{ width: 1080, height: 1350 }],
  },
  {
    ...LINKEDIN_COMMON,
    id: 'linkedin-landscape',
    labelKey: 'presets.linkedinLandscape',
    aspect: { width: 16, height: 9 },
    sizes: [{ width: 1920, height: 1080 }],
  },
  {
    id: 'youtube',
    platform: 'youtube',
    labelKey: 'presets.youtube',
    aspect: { width: 16, height: 9 },
    // 6375112 "Recommended resolution & aspect ratios" for 16:9.
    sizes: [
      { width: 3840, height: 2160 },
      { width: 2560, height: 1440 },
      { width: 1920, height: 1080 },
    ],
    // 1722171 lists common rates up to 60 fps.
    maxFrameRate: 60,
    hevc: 'unverified',
    fallbackCodec: 'h264',
    verification: 'official',
    sources: [YT_RES, YT_ENCODING],
  },
  {
    id: 'youtube-shorts',
    platform: 'youtube',
    labelKey: 'presets.youtubeShorts',
    aspect: { width: 9, height: 16 },
    // 10059070: Shorts have a maximum resolution of 1080p; up to 3 minutes.
    sizes: [{ width: 1080, height: 1920 }],
    maxFrameRate: 60,
    maxDurationMs: 3 * MIN,
    hevc: 'unverified',
    fallbackCodec: 'h264',
    // The 9:16 shape is from the product spec; Google says "square or vertical".
    verification: 'partial',
    sources: [SHORTS_1, SHORTS_2, YT_ENCODING],
  },
];

/**
 * YouTube SDR upload bitrates in bits/s (1722171), used as the bitrate
 * reference for every preset. Values are the low end of each stated range.
 */
export const REFERENCE_BITRATES: readonly {
  height: number;
  standardFps: number;
  highFps: number;
}[] = [
  { height: 2160, standardFps: 35 * MB, highFps: 53 * MB },
  { height: 1440, standardFps: 16 * MB, highFps: 24 * MB },
  { height: 1080, standardFps: 8 * MB, highFps: 12 * MB },
  { height: 720, standardFps: 5 * MB, highFps: 7.5 * MB },
];

/** AAC-LC, 48 kHz stereo at 384 kbps (1722171). */
export const REFERENCE_AUDIO = { sampleRate: 48000, bitrate: 384_000 } as const;

export function getPreset(id: PresetId): PlatformPreset {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) {
    throw new Error(`Unknown preset: ${id}`);
  }
  return preset;
}

export function presetsForPlatform(platform: PlatformId): PlatformPreset[] {
  return PRESETS.filter((p) => p.platform === platform);
}
