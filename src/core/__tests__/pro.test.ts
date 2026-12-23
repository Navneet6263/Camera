import {
  availableWbPresets,
  awbModeFor,
  defaultProSettings,
  deviceRotation,
  diopterToMeters,
  equivalentFocalLength,
  evToCompensationSteps,
  exposureForAngle,
  focusStops,
  formatTimecode,
  formatFocusDistance,
  frameDurationNs,
  pickFpsRange,
  proFrameRates,
  proLenses,
  proResolutions,
  recordingRotation,
  shutterAngle,
  type ProCameraInfo,
} from '../capture/pro';

const cam = (over: Partial<ProCameraInfo> = {}): ProCameraInfo => ({
  id: '0',
  facing: 'back',
  hardwareLevel: 'full',
  manualSensor: true,
  isoRange: { min: 50, max: 3200 },
  exposureNsRange: { min: 10_000, max: 500_000_000 },
  minFocusDiopters: 10,
  focalLengthsMm: [6.9],
  sensorWidthMm: 9.8,
  sensorHeightMm: 7.4,
  awbModes: ['auto', 'incandescent', 'daylight', 'shade'],
  aeCompensation: { min: -12, max: 12, step: 1 / 6 },
  fpsRanges: [
    { min: 15, max: 30 },
    { min: 30, max: 30 },
    { min: 60, max: 60 },
    { min: 24, max: 24 },
  ],
  videoSizes: [
    { width: 3840, height: 2160 },
    { width: 1920, height: 1080 },
    { width: 1440, height: 1080 },
  ],
  zoomRatio: { min: 1, max: 10 },
  videoStabilization: true,
  torch: true,
  sensorOrientation: 90,
  ...over,
});

describe('lenses', () => {
  it('computes the 35 mm equivalent focal length', () => {
    expect(equivalentFocalLength(cam())).toBe(24);
    expect(equivalentFocalLength(cam({ focalLengthsMm: [] }))).toBeNull();
    expect(equivalentFocalLength(cam({ sensorWidthMm: 0, sensorHeightMm: 0 }))).toBeNull();
  });

  it('lists usable back lenses, widest first', () => {
    const tele = cam({ id: '2', focalLengthsMm: [20] });
    const ultra = cam({ id: '1', focalLengthsMm: [2.2] });
    const front = cam({ id: '3', facing: 'front' });
    const auto = cam({ id: '4', manualSensor: false });
    const noFocal = cam({ id: '5', focalLengthsMm: [] });
    const legacy = cam({ id: '6', hardwareLevel: 'legacy' });
    const ids = proLenses([tele, cam(), front, ultra, auto, noFocal, legacy]).map((c) => c.id);
    // Lenses without manual sensor control still get Pro framing; only LEGACY is left out.
    expect(ids).toEqual(['5', '1', '0', '4', '2']);
  });
});

describe('formats', () => {
  it('offers only fixed frame rates', () => {
    expect(proFrameRates(cam().fpsRanges)).toEqual([24, 30, 60]);
  });

  it('prefers the fixed range for a frame rate', () => {
    expect(pickFpsRange(cam().fpsRanges, 30)).toEqual({ min: 30, max: 30 });
    expect(pickFpsRange([{ min: 15, max: 25 }], 25)).toEqual({ min: 15, max: 25 });
    expect(
      pickFpsRange(
        [
          { min: 30, max: 30 },
          { min: 15, max: 30 },
        ],
        30,
      ),
    ).toEqual({ min: 30, max: 30 });
    expect(pickFpsRange(cam().fpsRanges, 120)).toBeNull();
  });

  it('matches resolutions exactly', () => {
    expect(proResolutions(cam().videoSizes)).toEqual(['4k', '1080p']);
  });
});

describe('shutter', () => {
  it('converts between angle and exposure time', () => {
    expect(frameDurationNs(25)).toBe(40_000_000);
    expect(shutterAngle(20_000_000, 25)).toBe(180);
    expect(exposureForAngle(180, 25, cam().exposureNsRange)).toBe(20_000_000);
    expect(exposureForAngle(360, 25, { min: 0, max: 30_000_000 })).toBe(30_000_000);
    expect(exposureForAngle(1, 25, { min: 1_000_000, max: 1e9 })).toBe(1_000_000);
  });

  it('turns EV into device steps within range', () => {
    expect(evToCompensationSteps(1, cam().aeCompensation)).toBe(6);
    expect(evToCompensationSteps(-5, cam().aeCompensation)).toBe(-12);
    expect(evToCompensationSteps(1, { min: 0, max: 0, step: 0 })).toBe(0);
  });
});

describe('focus and white balance', () => {
  it('shows focus distance', () => {
    expect(diopterToMeters(0)).toBe(Infinity);
    expect(diopterToMeters(2)).toBe(0.5);
    expect(formatFocusDistance(0)).toBe('∞');
    expect(formatFocusDistance(0.5)).toBe('2 m');
    expect(formatFocusDistance(4)).toBe('25 cm');
  });

  it('maps presets to supported AWB modes', () => {
    expect(availableWbPresets(cam().awbModes)).toEqual(['tungsten', 'daylight', 'shade']);
    expect(awbModeFor('auto')).toBe('auto');
    expect(awbModeFor('cloudy')).toBe('cloudy-daylight');
  });
});

describe('defaults and rotation', () => {
  it('starts fully automatic at the chosen frame rate', () => {
    const s = defaultProSettings(cam(), 24);
    expect(s).toMatchObject({ exposureMode: 'auto', fpsMin: 24, fpsMax: 24, zoomRatio: 1 });
    expect(shutterAngle(s.exposureNs, 24)).toBe(180);
    expect(defaultProSettings(cam(), 120)).toMatchObject({ fpsMin: 15, fpsMax: 30 });
    expect(defaultProSettings(cam({ fpsRanges: [] }), 50)).toMatchObject({ fpsMin: 50 });
  });

  it('computes the file rotation for back and front cameras', () => {
    expect(recordingRotation(90, 0)).toBe(90);
    expect(recordingRotation(90, 90)).toBe(180);
    expect(recordingRotation(270, 90, true)).toBe(180);
    expect(recordingRotation(270, 0, true)).toBe(270);
  });

  it('reads the phone rotation from gravity with hysteresis', () => {
    expect(deviceRotation(0, -1, 0)).toBe(0);
    expect(deviceRotation(-1, 0, 0)).toBe(90);
    expect(deviceRotation(1, 0, 0)).toBe(270);
    expect(deviceRotation(0, 1, 0)).toBe(180);
    // 50° is between portrait and 90°: not clearly sideways yet.
    const x = -Math.sin((50 * Math.PI) / 180);
    const y = -Math.cos((50 * Math.PI) / 180);
    expect(deviceRotation(x, y, 0)).toBe(0);
    expect(deviceRotation(0, 0, 90)).toBe(90);
  });
});

describe('focus stops and timecode', () => {
  it('offers the focus distances the lens can reach', () => {
    expect(focusStops(2)).toEqual([0, 0.2, 1 / 3, 0.5, 1, 2]);
    expect(focusStops(0)).toEqual([]);
  });

  it('formats cinema timecode', () => {
    expect(formatTimecode(0, 25)).toBe('00:00:00:00');
    expect(formatTimecode(3_723_520, 25)).toBe('01:02:03:13');
    expect(formatTimecode(-5, 0)).toBe('00:00:00:00');
    expect(formatTimecode(1500, 0)).toBe('00:00:01:00');
  });
});
