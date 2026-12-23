import type { MediaInfo } from '../engine/contract';
import {
  clipToTrim,
  cutHints,
  detectSilences,
  envelopeDurationMs,
  keepSegments,
  totalMs,
} from '../smart/audio';
import { splitForMaxDuration } from '../smart/autoSplit';
import { planExportAll } from '../smart/oneShoot';
import {
  exposureScore,
  frameScore,
  pickThumbnail,
  sampleTimes,
  toFrameSamples,
} from '../smart/thumbnail';
import { outputDurationMs } from '../timeline';

const env = (levels: number[]) => ({ windowMs: 100, levelsDb: levels });
const LOUD = -10;
const QUIET = -60;
const opts = { thresholdDb: -40, minSilenceMs: 300, padMs: 50 };

describe('silence detection', () => {
  it('finds quiet runs long enough to matter', () => {
    const e = env([LOUD, QUIET, QUIET, QUIET, LOUD, QUIET, LOUD, QUIET, QUIET, QUIET]);
    expect(envelopeDurationMs(e)).toBe(1000);
    expect(detectSilences(e, opts)).toEqual([
      { startMs: 100, endMs: 400 },
      { startMs: 700, endMs: 1000 },
    ]);
  });

  it('uses defaults and rejects bad windows', () => {
    expect(detectSilences(env(Array(10).fill(QUIET)))).toEqual([{ startMs: 0, endMs: 1000 }]);
    expect(() => detectSilences({ windowMs: 0, levelsDb: [] })).toThrow('windowMs');
  });

  it('keeps padding next to speech only', () => {
    const silences = [
      { startMs: 0, endMs: 500 },
      { startMs: 2000, endMs: 3000 },
      { startMs: 9000, endMs: 10_000 },
    ];
    const keep = keepSegments(10_000, silences, 100);
    expect(keep).toEqual([
      { startMs: 400, endMs: 2100 },
      { startMs: 2900, endMs: 9100 },
    ]);
    expect(totalMs(keep)).toBe(7900);
  });

  it('ignores silences smaller than the padding', () => {
    expect(keepSegments(5000, [{ startMs: 1000, endMs: 1150 }], 100)).toEqual([
      { startMs: 0, endMs: 5000 },
    ]);
  });

  it('gives cut hints and clips ranges to a trim', () => {
    expect(cutHints([{ startMs: 1000, endMs: 2001 }])).toEqual([1501]);
    expect(
      clipToTrim(
        [
          { startMs: 0, endMs: 1000 },
          { startMs: 1500, endMs: 4000 },
        ],
        { startMs: 2000, endMs: 3000 },
      ),
    ).toEqual([{ startMs: 2000, endMs: 3000 }]);
  });
});

describe('auto split', () => {
  it('splits at the latest pause in the window', () => {
    const parts = splitForMaxDuration(
      { startMs: 0, endMs: 400_000 },
      1,
      180_000,
      [100_000, 150_000, 170_000, 300_000],
    );
    expect(parts).toEqual([
      { startMs: 0, endMs: 170_000 },
      { startMs: 170_000, endMs: 300_000 },
      { startMs: 300_000, endMs: 400_000 },
    ]);
  });

  it('cuts hard when there is no usable pause', () => {
    const parts = splitForMaxDuration({ startMs: 0, endMs: 400_000 }, 2, 180_000);
    expect(parts.map((p) => outputDurationMs(p, 2))).toEqual([180_000, 20_000]);
  });

  it('returns the clip when it already fits, and rejects bad input', () => {
    expect(splitForMaxDuration({ startMs: 5, endMs: 10 }, 1, 100)).toEqual([
      { startMs: 5, endMs: 10 },
    ]);
    expect(() => splitForMaxDuration({ startMs: 0, endMs: 1 }, 0, 100)).toThrow('Invalid');
    expect(() => splitForMaxDuration({ startMs: 0, endMs: 1 }, 1, 0)).toThrow('Invalid');
  });
});

describe('thumbnail', () => {
  const face = { x: 0.4, y: 0.2, width: 0.2, height: 0.3 };

  it('scores exposure', () => {
    expect(exposureScore(0.5)).toBe(1);
    expect(exposureScore(0)).toBe(0);
    expect(exposureScore(1)).toBe(0);
  });

  it('prefers sharp, well exposed frames with a face in the crop', () => {
    const samples = [
      { timeMs: 0, sharpness: 0.9, brightness: 0.5 },
      { timeMs: 1000, sharpness: 0.8, brightness: 0.5, face },
      { timeMs: 2000, sharpness: 0.2, brightness: 0.95, face },
    ];
    expect(pickThumbnail(samples)?.timeMs).toBe(1000);
    const cropWithoutFace = { x: 0, y: 0, width: 0.3, height: 1 };
    expect(pickThumbnail(samples, cropWithoutFace)?.timeMs).toBe(0);
    expect(pickThumbnail([])).toBeNull();
  });

  it('scores face size relative to the crop', () => {
    const sample = { timeMs: 0, sharpness: 0, brightness: 0, face };
    const tight = { x: 0.3, y: 0.1, width: 0.4, height: 0.6 };
    expect(frameScore(sample, tight)).toBeGreaterThan(0);
    expect(frameScore(sample)).toBeCloseTo(0.18);
  });
});

describe('export all plan', () => {
  const source: MediaInfo = {
    uri: 'file:///m.mp4',
    durationMs: 400_000,
    width: 3840,
    height: 2160,
    rotationDegrees: 0,
    frameRate: 30,
    videoMimeType: 'video/hevc',
    bitrate: 0,
    hasAudio: true,
    isHdr: false,
    fileSizeBytes: 0,
  };

  it('splits long clips for Shorts and keeps others whole', () => {
    const plan = planExportAll({
      source,
      presetIds: ['youtube', 'youtube-shorts', 'youtube'],
      splitLongClips: true,
      cutHintsMs: [170_000],
      subjectCenter: { x: 0.4, y: 0.5 },
    });
    const yt = plan.variants.filter((v) => v.spec.presetId === 'youtube');
    const shorts = plan.variants.filter((v) => v.spec.presetId === 'youtube-shorts');
    expect(yt).toHaveLength(1);
    expect(shorts.map((s) => [s.part, s.partCount])).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    expect(shorts[0]?.spec.trim).toEqual({ startMs: 0, endMs: 170_000 });
    expect(shorts[0]?.spec.cropCenter).toEqual({ x: 0.4, y: 0.5 });
    expect(plan.skipped).toEqual([]);
  });

  it('trims to the maximum when splitting is off', () => {
    const plan = planExportAll({ source, presetIds: ['youtube-shorts'], splitLongClips: false });
    expect(plan.variants).toHaveLength(1);
    expect(plan.variants[0]?.spec.trim).toEqual({ startMs: 0, endMs: 180_000 });
  });

  it('skips platforms the clip is too short for', () => {
    const plan = planExportAll({
      source,
      presetIds: ['linkedin-square'],
      trim: { startMs: 0, endMs: 2000 },
      splitLongClips: true,
    });
    expect(plan).toEqual({
      variants: [],
      skipped: [{ presetId: 'linkedin-square', reason: 'duration.tooShort' }],
    });
  });

  it('drops a split tail shorter than the platform minimum', () => {
    const long = { ...source, durationMs: 15 * 60 * 1000 + 1000 };
    const plan = planExportAll({
      source: long,
      presetIds: ['linkedin-square'],
      splitLongClips: true,
    });
    expect(plan.variants).toHaveLength(1);
    expect(plan.variants[0]?.partCount).toBe(1);
  });
});

describe('frame measurements', () => {
  it('scores sharpness relative to the sharpest frame', () => {
    const samples = toFrameSamples([
      { timeMs: 0, meanLuma: 0, laplacianVariance: 50 },
      { timeMs: 1000, meanLuma: 255, laplacianVariance: 200 },
      { timeMs: 2000, meanLuma: 300, laplacianVariance: 0 },
    ]);
    expect(samples.map((s) => s.sharpness)).toEqual([0.25, 1, 0]);
    expect(samples.map((s) => s.brightness)).toEqual([0, 1, 1]);
  });

  it('gives zero sharpness when no frame has detail', () => {
    expect(toFrameSamples([{ timeMs: 0, meanLuma: 128, laplacianVariance: 0 }])[0]?.sharpness).toBe(
      0,
    );
  });

  it('spreads sample times inside the range', () => {
    expect(sampleTimes(0, 10_000, 4)).toEqual([1250, 3750, 6250, 8750]);
    expect(sampleTimes(0, 10_000, 0)).toEqual([]);
    expect(sampleTimes(5000, 5000, 3)).toEqual([]);
  });
});
