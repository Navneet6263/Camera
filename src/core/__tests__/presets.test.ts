import { aspectValue } from '../geometry';
import { getPreset, PRESETS, presetsForPlatform, REFERENCE_BITRATES } from '../presets';

describe('presets', () => {
  it('has unique ids', () => {
    const ids = PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(PRESETS.map((p) => [p.id, p] as const))('%s sizes match its aspect', (_id, preset) => {
    for (const size of preset.sizes) {
      expect(aspectValue(size)).toBeCloseTo(aspectValue(preset.aspect), 2);
      expect(size.width % 2).toBe(0);
      expect(size.height % 2).toBe(0);
    }
  });

  it.each(PRESETS.map((p) => [p.id, p] as const))('%s sizes are sorted largest first', (_id, p) => {
    const areas = p.sizes.map((s) => s.width * s.height);
    expect([...areas].sort((a, b) => b - a)).toEqual(areas);
  });

  it.each(PRESETS.map((p) => [p.id, p] as const))('%s names a source', (_id, preset) => {
    expect(preset.sources.length).toBeGreaterThan(0);
    for (const url of preset.sources) {
      expect(url).toMatch(/^https:\/\//);
    }
  });

  it('matches the product spec sizes', () => {
    expect(getPreset('instagram-reel').sizes).toEqual([{ width: 1080, height: 1920 }]);
    expect(getPreset('youtube-shorts').sizes).toEqual([{ width: 1080, height: 1920 }]);
    expect(getPreset('instagram-feed').sizes).toEqual([{ width: 1080, height: 1350 }]);
    expect(getPreset('youtube').sizes[0]).toEqual({ width: 3840, height: 2160 });
    expect(presetsForPlatform('linkedin').map((p) => p.sizes[0])).toEqual([
      { width: 1080, height: 1080 },
      { width: 1080, height: 1350 },
      { width: 1920, height: 1080 },
    ]);
  });

  it('never uses HEVC where the platform does not list it', () => {
    for (const p of presetsForPlatform('linkedin')) {
      expect(p.hevc).toBe('not-listed');
      expect(p.fallbackCodec).toBe('h264');
    }
  });

  it('throws on unknown ids', () => {
    expect(() => getPreset('tiktok' as never)).toThrow('Unknown preset');
  });

  it('has a reference bitrate table', () => {
    expect(REFERENCE_BITRATES.length).toBeGreaterThan(1);
  });
});
