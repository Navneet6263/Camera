import {
  CENTER_SCALE,
  MAX_UPSCALE,
  minCropHeight,
  SUBJECT_FILL,
  virtualAngles,
} from '../multicam/angles';
import { angleShare, buildEdl, DEFAULT_EDL_OPTIONS, shotsToKeyframes } from '../multicam/edl';
import { isRectInsideFrame } from '../geometry';

const UHD = { width: 3840, height: 2160 };
const REEL = { width: 9, height: 16 };
const REEL_OUT = { width: 1080, height: 1920 };
const WIDE = { width: 16, height: 9 };
const WIDE_OUT = { width: 1920, height: 1080 };
const FACE = { x: 0.45, y: 0.2, width: 0.08, height: 0.14 };

describe('virtual angles', () => {
  it('limits upscaling', () => {
    expect(minCropHeight(UHD, WIDE_OUT)).toBeCloseTo(1080 / MAX_UPSCALE / 2160);
    expect(minCropHeight({ width: 1280, height: 720 }, WIDE_OUT)).toBe(1);
  });

  it('frames wide, medium and close around a face', () => {
    const a = virtualAngles({ master: UHD, aspect: WIDE, output: WIDE_OUT, subject: FACE });
    expect(a.wide).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(a.medium.height).toBeCloseTo(FACE.height / SUBJECT_FILL.medium);
    expect(a.close.height).toBeCloseTo(FACE.height / SUBJECT_FILL.close);
    for (const r of Object.values(a)) expect(isRectInsideFrame(r)).toBe(true);
    // The face centre sits on the upper third of the close-up.
    const faceY = FACE.y + FACE.height / 2;
    expect((faceY - a.close.y) / a.close.height).toBeCloseTo(1 / 3);
  });

  it('keeps every angle at the output aspect', () => {
    const a = virtualAngles({ master: UHD, aspect: REEL, output: REEL_OUT, subject: FACE });
    for (const r of Object.values(a)) {
      expect((r.width * UHD.width) / (r.height * UHD.height)).toBeCloseTo(9 / 16);
    }
  });

  it('widens a close-up that would be too soft', () => {
    const tiny = { x: 0.5, y: 0.5, width: 0.01, height: 0.01 };
    const a = virtualAngles({ master: UHD, aspect: REEL, output: REEL_OUT, subject: tiny });
    expect(a.close.height).toBeCloseTo(minCropHeight(UHD, REEL_OUT));
  });

  it('falls back to centred scaling without a subject', () => {
    const a = virtualAngles({ master: UHD, aspect: WIDE, output: WIDE_OUT });
    expect(a.medium.height).toBeCloseTo(CENTER_SCALE.medium);
    expect(a.close.height).toBeCloseTo(Math.max(CENTER_SCALE.close, minCropHeight(UHD, WIDE_OUT)));
    expect(a.close.y + a.close.height / 2).toBeCloseTo(0.5);
  });

  it('caps a subject crop at the largest crop', () => {
    const huge = { x: 0.2, y: 0.1, width: 0.6, height: 0.8 };
    const a = virtualAngles({ master: UHD, aspect: WIDE, output: WIDE_OUT, subject: huge });
    expect(a.medium.height).toBe(1);
  });
});

describe('edit decision list', () => {
  const opts = { minShotMs: 2000, maxShotMs: 6000, pattern: ['wide', 'close', 'medium'] as const };

  it('covers the whole clip without gaps', () => {
    const shots = buildEdl(30_000, [], opts);
    expect(shots[0]?.startMs).toBe(0);
    expect(shots[shots.length - 1]?.endMs).toBe(30_000);
    shots.slice(1).forEach((s, i) => expect(s.startMs).toBe(shots[i]?.endMs));
  });

  it('keeps shot lengths inside the limits', () => {
    for (const s of buildEdl(61_234, [], opts)) {
      expect(s.endMs - s.startMs).toBeGreaterThanOrEqual(2000);
      expect(s.endMs - s.startMs).toBeLessThanOrEqual(6000);
    }
  });

  it('cuts at the hint closest to the target length', () => {
    const shots = buildEdl(20_000, [2500, 3900, 5800], opts);
    expect(shots[0]?.endMs).toBe(3900);
  });

  it('never repeats an angle back to back', () => {
    const shots = buildEdl(60_000, [], { ...opts, pattern: ['close', 'close', 'wide'] });
    shots.slice(1).forEach((s, i) => expect(s.angle).not.toBe(shots[i]?.angle));
  });

  it('moves the last cut back instead of leaving a tiny tail', () => {
    // The pause at 6000 would leave a 1000 ms tail, shorter than the 2000 ms minimum.
    const shots = buildEdl(7000, [6000], opts);
    expect(shots.map((s) => s.endMs)).toEqual([5000, 7000]);
  });

  it('runs one shot to the end when a split would be too short', () => {
    const shots = buildEdl(6500, [], {
      minShotMs: 4000,
      maxShotMs: 6000,
      pattern: ['wide', 'close'],
    });
    expect(shots).toEqual([{ startMs: 0, endMs: 6500, angle: 'wide' }]);
  });

  it('handles short and empty input', () => {
    expect(buildEdl(1000, [], opts)).toEqual([{ startMs: 0, endMs: 1000, angle: 'wide' }]);
    expect(buildEdl(0)).toEqual([]);
    expect(buildEdl(1000, [], { ...opts, pattern: [] })).toEqual([]);
    expect(() => buildEdl(1000, [], { ...opts, minShotMs: 0 })).toThrow('Invalid shot');
    expect(() => buildEdl(1000, [], { ...opts, maxShotMs: 10 })).toThrow('Invalid shot');
    expect(buildEdl(10_000).length).toBeGreaterThan(1);
    expect(DEFAULT_EDL_OPTIONS.pattern.length).toBeGreaterThan(0);
  });

  it('builds step keyframes and an angle summary', () => {
    const angles = virtualAngles({ master: UHD, aspect: WIDE, output: WIDE_OUT, subject: FACE });
    const shots = buildEdl(12_000, [], opts);
    const keys = shotsToKeyframes(shots, angles, 5000);
    expect(keys[0]).toEqual({ sourceTimeMs: 5000, rect: angles.wide });
    expect(keys).toHaveLength(shots.length);
    expect(shotsToKeyframes(shots, angles)[0]?.sourceTimeMs).toBe(0);
    const share = angleShare(shots);
    expect(share.wide + share.medium + share.close).toBeCloseTo(1);
    expect(angleShare([])).toEqual({ wide: 0, medium: 0, close: 0 });
  });
});
