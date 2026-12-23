import {
  countdownRemaining,
  isLevel,
  readingTimeMs,
  rollDegrees,
  smoothValue,
  teleprompterOffset,
  wordCount,
} from '../capture/aids';
import {
  availableDynamicRanges,
  availableFps,
  availableResolutions,
  LOW_STORAGE_WARNING_MS,
  masterBitrate,
  pickFps,
  pickResolution,
  remainingRecordingMs,
  STORAGE_RESERVE_BYTES,
  thermalAdvice,
} from '../capture/formats';
import {
  activeLens,
  neutralZoom,
  pinchZoom,
  roundDisplay,
  toDeviceZoom,
  toDisplayZoom,
  zoomPresets,
  type LensDeviceInfo,
} from '../capture/lens';
import {
  formatShutter,
  isoStopsWithin,
  maxShutterForFps,
  shutterFor180Degrees,
  shutterStopsWithin,
  snapExposureBias,
  snapLensPosition,
} from '../capture/manual';

// iOS-style triple camera: device zoom 1 = ultra-wide, switches at 2 (wide) and 6 (tele).
const TRIPLE: LensDeviceInfo = {
  minZoom: 1,
  maxZoom: 30,
  zoomLensSwitchFactors: [2, 6],
  physicalLenses: ['ultra-wide-angle', 'wide-angle', 'telephoto'],
};
// Android zoom-ratio style: 0.6 = ultra-wide, 1 = main, tele at 3.
const ANDROID: LensDeviceInfo = {
  minZoom: 0.6,
  maxZoom: 10,
  zoomLensSwitchFactors: [3],
  physicalLenses: ['ultra-wide-angle', 'wide-angle', 'telephoto'],
};
const SINGLE: LensDeviceInfo = {
  minZoom: 1,
  maxZoom: 8,
  zoomLensSwitchFactors: [],
  physicalLenses: ['wide-angle'],
};

describe('lens and zoom', () => {
  it('finds the neutral zoom', () => {
    expect(neutralZoom(TRIPLE)).toBe(2);
    expect(neutralZoom(ANDROID)).toBe(1);
    expect(neutralZoom(SINGLE)).toBe(1);
    expect(neutralZoom({ ...TRIPLE, zoomLensSwitchFactors: [] })).toBe(1);
  });

  it('converts display and device zoom', () => {
    expect(toDisplayZoom(TRIPLE, 1)).toBe(0.5);
    expect(toDeviceZoom(TRIPLE, 2)).toBe(4);
    expect(toDeviceZoom(TRIPLE, 100)).toBe(30);
    expect(roundDisplay(0.567)).toBe(0.6);
    expect(roundDisplay(12.4)).toBe(12);
  });

  it('offers only reachable presets', () => {
    expect(zoomPresets(TRIPLE)).toEqual([
      { display: 0.5, zoom: 1 },
      { display: 1, zoom: 2 },
      { display: 2, zoom: 4 },
      { display: 4, zoom: 8 },
    ]);
    expect(zoomPresets(ANDROID).map((p) => p.display)).toEqual([0.6, 1, 2, 4]);
    expect(zoomPresets(SINGLE).map((p) => p.display)).toEqual([1, 2, 4]);
    expect(zoomPresets({ ...SINGLE, maxZoom: 3 }).map((p) => p.display)).toEqual([1, 2]);
  });

  it('removes presets that clamp to the same zoom', () => {
    expect(zoomPresets(SINGLE, [1, 1])).toHaveLength(1);
  });

  it('pinches within range', () => {
    expect(pinchZoom(TRIPLE, 2, 2)).toBe(4);
    expect(pinchZoom(TRIPLE, 2, 0.1)).toBe(1);
  });

  it('names the active lens', () => {
    expect(activeLens(TRIPLE, 1)).toBe('ultra-wide-angle');
    expect(activeLens(TRIPLE, 3)).toBe('wide-angle');
    expect(activeLens(TRIPLE, 10)).toBe('telephoto');
    expect(activeLens(ANDROID, 0.7)).toBe('ultra-wide-angle');
    expect(activeLens(ANDROID, 1.5)).toBe('wide-angle');
    expect(activeLens(ANDROID, 5)).toBe('telephoto');
    expect(activeLens({ ...ANDROID, zoomLensSwitchFactors: [] }, 5)).toBe('wide-angle');
    expect(activeLens(SINGLE, 4)).toBe('wide-angle');
    expect(activeLens({ ...SINGLE, physicalLenses: [] }, 1)).toBe('wide-angle');
  });
});

describe('formats', () => {
  const sizes = [
    { width: 2160, height: 3840 },
    { width: 1920, height: 1080 },
  ];

  it('offers resolutions the sensor covers', () => {
    expect(availableResolutions(sizes)).toEqual(['4k', '1080p', '720p']);
    expect(availableResolutions([{ width: 1920, height: 1080 }])).toEqual(['1080p', '720p']);
    expect(availableResolutions([])).toEqual([]);
  });

  it('offers frame rates inside the ranges', () => {
    expect(
      availableFps([
        { min: 15, max: 30 },
        { min: 60, max: 60 },
      ]),
    ).toEqual([24, 25, 30, 60]);
    expect(availableFps([{ min: 120, max: 240 }])).toEqual([120, 240]);
  });

  it('maps dynamic ranges', () => {
    expect(availableDynamicRanges([])).toEqual(['sdr']);
    expect(
      availableDynamicRanges([
        { bitDepth: 'hdr-10-bit', colorSpace: 'hlg-bt2020' },
        { bitDepth: 'hdr-10-bit', colorSpace: 'dolby-vision' },
        { bitDepth: 'hdr-10-bit', colorSpace: 'apple-log-2' },
      ]),
    ).toEqual(['sdr', 'hlg', 'dolby-vision', 'log']);
    expect(availableDynamicRanges([{ bitDepth: 'sdr-8-bit', colorSpace: 'hlg-bt2020' }])).toEqual([
      'sdr',
    ]);
  });

  it('picks the wanted or next lower option', () => {
    expect(pickResolution(['4k', '1080p'], '4k')).toBe('4k');
    expect(pickResolution(['1080p', '720p'], '4k')).toBe('1080p');
    expect(pickResolution(['8k'], '1080p')).toBe('8k');
    expect(pickResolution([], '4k')).toBeNull();
    expect(pickFps([30, 60], 60)).toBe(60);
    expect(pickFps([24, 30], 60)).toBe(30);
    expect(pickFps([120], 60)).toBe(120);
    expect(pickFps([], 30)).toBeNull();
  });

  it('sizes the master bitrate', () => {
    expect(masterBitrate('4k', 30, false)).toBe(70_000_000);
    expect(masterBitrate('4k', 30, true)).toBe(49_000_000);
    expect(masterBitrate('1080p', 60, false)).toBe(24_000_000);
  });

  it('estimates remaining recording time', () => {
    const tenGb = 10_000_000_000;
    const ms = remainingRecordingMs(tenGb, 80_000_000);
    expect(ms).toBe(Math.floor(((tenGb - STORAGE_RESERVE_BYTES) * 8 * 1000) / 80_000_000));
    expect(remainingRecordingMs(STORAGE_RESERVE_BYTES, 1)).toBe(0);
    expect(remainingRecordingMs(tenGb, 0)).toBe(0);
    expect(LOW_STORAGE_WARNING_MS).toBeGreaterThan(0);
  });

  it('gives thermal advice', () => {
    expect(thermalAdvice('critical', '1080p')).toBe('stop-soon');
    expect(thermalAdvice('serious', '4k')).toBe('suggest-1080p');
    expect(thermalAdvice('serious', '8k')).toBe('suggest-1080p');
    expect(thermalAdvice('serious', '1080p')).toBe('none');
    expect(thermalAdvice('nominal', '4k')).toBe('none');
  });
});

describe('manual controls', () => {
  const shutterRange = { min: 1 / 8000, max: 1 / 30 };

  it('filters stops by device range', () => {
    expect(shutterStopsWithin(shutterRange)[0]).toBe(1 / 30);
    expect(isoStopsWithin({ min: 100, max: 800 })).toEqual([100, 125, 200, 400, 800]);
  });

  it('formats shutter speeds', () => {
    expect(formatShutter(1 / 50)).toBe('1/50');
    expect(formatShutter(2)).toBe('2s');
    expect(formatShutter(0)).toBe('–');
  });

  it('applies the 180° rule', () => {
    expect(shutterFor180Degrees(25, shutterRange)).toBe(1 / 50);
    expect(shutterFor180Degrees(30, shutterRange)).toBe(1 / 60);
    expect(shutterFor180Degrees(60, shutterRange)).toBe(1 / 120);
    expect(shutterFor180Degrees(30, { min: 0.5, max: 1 })).toBe(0.5);
    expect(maxShutterForFps(60)).toBe(1 / 60);
  });

  it('snaps bias and lens position', () => {
    expect(snapExposureBias(0.4, { min: -2, max: 2 })).toBeCloseTo(1 / 3);
    expect(snapExposureBias(5, { min: -2, max: 2 })).toBe(2);
    expect(snapLensPosition(0.123)).toBe(0.12);
    expect(snapLensPosition(-1)).toBe(0);
  });
});

describe('shooting aids', () => {
  it('measures roll against the nearest orientation', () => {
    expect(rollDegrees(0, 1)).toBe(0);
    expect(rollDegrees(0, 0)).toBe(0);
    expect(rollDegrees(1, 0)).toBe(0);
    expect(rollDegrees(Math.sin(0.1), Math.cos(0.1))).toBeCloseTo((0.1 * 180) / Math.PI);
    expect(isLevel(0.5)).toBe(true);
    expect(isLevel(-2)).toBe(false);
    expect(smoothValue(0, 10, 0.2)).toBe(2);
  });

  it('scrolls the teleprompter', () => {
    expect(teleprompterOffset(2000, 50, 1000)).toBe(100);
    expect(teleprompterOffset(-5, 50, 1000)).toBe(0);
    expect(teleprompterOffset(100_000, 50, 1000)).toBe(1000);
  });

  it('counts words and reading time', () => {
    expect(wordCount('  नमस्ते  दुनिया hello ')).toBe(3);
    expect(wordCount('   ')).toBe(0);
    expect(readingTimeMs('a b c', 180)).toBe(1000);
    expect(readingTimeMs('a', 0)).toBe(0);
  });

  it('counts down', () => {
    expect(countdownRemaining(3, 0)).toBe(3);
    expect(countdownRemaining(3, 1500)).toBe(2);
    expect(countdownRemaining(3, 9999)).toBe(0);
  });
});
