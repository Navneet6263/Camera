import {
  clampTrim,
  fitTrimToMaxOutput,
  formatDuration,
  fullTrim,
  isSpeed,
  MIN_TRIM_LENGTH_MS,
  outputDurationMs,
  outputToSourceMs,
  sourceToOutputMs,
  SPEED_OPTIONS,
  trimLengthMs,
  validateTrim,
} from '../timeline';

describe('speed', () => {
  it('accepts only the offered speeds', () => {
    expect(SPEED_OPTIONS).toEqual([0.5, 1, 2, 4]);
    expect(isSpeed(2)).toBe(true);
    expect(isSpeed(3)).toBe(false);
  });
});

describe('trim', () => {
  it('builds a full trim and measures it', () => {
    expect(fullTrim(10_000.4)).toEqual({ startMs: 0, endMs: 10_000 });
    expect(fullTrim(-5)).toEqual({ startMs: 0, endMs: 0 });
    expect(trimLengthMs({ startMs: 1000, endMs: 4000 })).toBe(3000);
  });

  it('validates trims', () => {
    expect(validateTrim({ startMs: 0, endMs: 5000 }, 5000)).toEqual([]);
    expect(validateTrim({ startMs: -1, endMs: 5000 }, 5000)).toEqual(['trim.negativeStart']);
    expect(validateTrim({ startMs: 0, endMs: 6000 }, 5000)).toEqual(['trim.pastEnd']);
    expect(validateTrim({ startMs: 1000, endMs: 1200 }, 5000)).toEqual(['trim.tooShort']);
    expect(validateTrim({ startMs: NaN, endMs: 1 }, 5000)).toEqual(['trim.notFinite']);
  });

  it('clamps into range', () => {
    expect(clampTrim({ startMs: -100, endMs: 99_999 }, 10_000)).toEqual({
      startMs: 0,
      endMs: 10_000,
    });
  });

  it('keeps the minimum length when handles cross', () => {
    const t = clampTrim({ startMs: 4000, endMs: 3000 }, 10_000);
    expect(t).toEqual({ startMs: 4000, endMs: 4000 + MIN_TRIM_LENGTH_MS });
  });

  it('pulls the start back when the end hits the clip end', () => {
    const t = clampTrim({ startMs: 9900, endMs: 9950 }, 10_000);
    expect(t).toEqual({ startMs: 10_000 - MIN_TRIM_LENGTH_MS, endMs: 10_000 });
  });

  it('returns the whole clip when it is shorter than the minimum', () => {
    expect(clampTrim({ startMs: 100, endMs: 200 }, 300)).toEqual({ startMs: 0, endMs: 300 });
  });
});

describe('speed and duration', () => {
  const trim = { startMs: 2000, endMs: 12_000 };

  it.each([
    [0.5, 20_000],
    [1, 10_000],
    [2, 5000],
    [4, 2500],
  ])('speed %f gives %i ms', (speed, expected) => {
    expect(outputDurationMs(trim, speed)).toBe(expected);
  });

  it('rejects zero, negative and NaN speed', () => {
    expect(() => outputDurationMs(trim, 0)).toThrow('Invalid speed');
    expect(() => outputDurationMs(trim, -1)).toThrow('Invalid speed');
    expect(() => outputDurationMs(trim, NaN)).toThrow('Invalid speed');
  });

  it('maps times both ways', () => {
    expect(sourceToOutputMs(6000, trim, 2)).toBe(2000);
    expect(outputToSourceMs(2000, trim, 2)).toBe(6000);
    for (const speed of SPEED_OPTIONS) {
      expect(outputToSourceMs(sourceToOutputMs(7000, trim, speed), trim, speed)).toBe(7000);
    }
  });

  it('fits a trim to a maximum output length', () => {
    const long = { startMs: 0, endMs: 400_000 };
    const fitted = fitTrimToMaxOutput(long, 2, 180_000);
    expect(outputDurationMs(fitted, 2)).toBe(180_000);
    expect(fitted.startMs).toBe(0);
    expect(fitTrimToMaxOutput(trim, 1, 180_000)).toBe(trim);
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [-5, '0:00'],
    [9_999, '0:09'],
    [65_000, '1:05'],
    [3_600_000, '1:00:00'],
    [3_726_000, '1:02:06'],
  ])('%i ms -> %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
