import type { EncoderCapabilities, MediaInfo } from '../engine/contract';
import {
  buildNativeJob,
  canTransition,
  createExportJob,
  exportSegments,
  isFinished,
  MIN_SEGMENT_MS,
  segmentsOutputMs,
  transition,
  type BuildInput,
  type ExportVariantSpec,
} from '../exportJob';

const CAPS: EncoderCapabilities = {
  codecs: [
    { codec: 'hevc', hardwareAccelerated: true, maxWidth: 3840, maxHeight: 2160 },
    { codec: 'h264', hardwareAccelerated: true, maxWidth: 3840, maxHeight: 2160 },
  ],
};

const MASTER_4K: MediaInfo = {
  uri: 'file:///master.mp4',
  durationMs: 60_000,
  width: 3840,
  height: 2160,
  rotationDegrees: 0,
  frameRate: 30,
  videoMimeType: 'video/hevc',
  bitrate: 50_000_000,
  hasAudio: true,
  isHdr: false,
  fileSizeBytes: 375_000_000,
};

const SPEC: ExportVariantSpec = {
  presetId: 'instagram-reel',
  cropCenter: { x: 0.5, y: 0.5 },
  speed: 1,
  trim: { startMs: 0, endMs: 30_000 },
};

const input = (over: Partial<BuildInput> = {}): BuildInput => ({
  jobId: 'job-1',
  outputUri: 'file:///out/job-1.mp4',
  source: MASTER_4K,
  spec: SPEC,
  caps: CAPS,
  preferHevc: true,
  ...over,
});

describe('buildNativeJob', () => {
  it('resolves a reel from a 4K landscape master', () => {
    const result = buildNativeJob(input());
    if (!result.ok) throw new Error(result.issues.join());
    const { job } = result;
    expect(job.output).toMatchObject({ width: 1080, height: 1920, frameRate: 30, codec: 'hevc' });
    expect(job.crop).toHaveLength(1);
    expect(job.crop[0]?.rect.height).toBe(1);
    expect(job.segments).toEqual([{ startMs: 0, endMs: 30_000 }]);
    expect(job.speed).toBe(1);
    expect(job.toneMapToSdr).toBe(false);
    expect(job.hasAudio).toBe(true);
    expect(result.codecReason).toBe('hevc-preferred');
  });

  it('exports YouTube in 4K only when the master is 4K', () => {
    const yt = { ...SPEC, presetId: 'youtube' as const };
    const uhd = buildNativeJob(input({ spec: yt }));
    expect(uhd.ok && uhd.job.output.width).toBe(3840);
    const hd = buildNativeJob(
      input({ spec: yt, source: { ...MASTER_4K, width: 1920, height: 1080 } }),
    );
    expect(hd.ok && hd.job.output.width).toBe(1920);
  });

  it('respects rotation of a portrait master', () => {
    const portrait = { ...MASTER_4K, rotationDegrees: 90 };
    const result = buildNativeJob(input({ source: portrait }));
    expect(result.ok && result.job.crop[0]?.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('forces H.264 for LinkedIn', () => {
    const result = buildNativeJob(input({ spec: { ...SPEC, presetId: 'linkedin-square' } }));
    expect(result.ok && result.job.output.codec).toBe('h264');
  });

  it('rejects an invalid source', () => {
    expect(buildNativeJob(input({ source: { ...MASTER_4K, durationMs: 0 } }))).toEqual({
      ok: false,
      issues: ['source.invalid'],
    });
  });

  it('collects trim, speed and crop issues', () => {
    const bad = {
      ...SPEC,
      speed: 3 as never,
      cropCenter: { x: 2, y: 0.5 },
      trim: { startMs: 0, endMs: 90_000 },
    };
    const result = buildNativeJob(input({ spec: bad }));
    expect(result).toEqual({
      ok: false,
      issues: ['trim.pastEnd', 'speed.invalid', 'crop.invalidCenter'],
    });
  });

  it('enforces platform duration limits', () => {
    const long = { ...MASTER_4K, durationMs: 400_000 };
    const shorts = {
      ...SPEC,
      presetId: 'youtube-shorts' as const,
      trim: { startMs: 0, endMs: 200_000 },
    };
    expect(buildNativeJob(input({ source: long, spec: shorts }))).toEqual({
      ok: false,
      issues: ['duration.tooLong'],
    });
    const atTwoX = { ...shorts, speed: 2 as const };
    expect(buildNativeJob(input({ source: long, spec: atTwoX })).ok).toBe(true);
    const tiny = {
      ...SPEC,
      presetId: 'linkedin-square' as const,
      trim: { startMs: 0, endMs: 2000 },
    };
    expect(buildNativeJob(input({ spec: tiny }))).toEqual({
      ok: false,
      issues: ['duration.tooShort'],
    });
  });

  it('reports when no encoder fits', () => {
    expect(buildNativeJob(input({ caps: { codecs: [] } }))).toEqual({
      ok: false,
      issues: ['codec.unavailable'],
    });
  });
});

describe('job state machine', () => {
  const job = createExportJob('j', 'p', SPEC, 1000);

  it('starts queued', () => {
    expect(job).toMatchObject({ status: 'queued', progress: 0, createdAt: 1000, updatedAt: 1000 });
  });

  it('allows the normal path', () => {
    const running = transition(job, 'running', 2000, { progress: 0.4 });
    expect(running).toMatchObject({ status: 'running', progress: 0.4, updatedAt: 2000 });
    const done = transition(running, 'completed', 3000, { outputUri: 'file:///x.mp4' });
    expect(done).toMatchObject({ status: 'completed', progress: 1, outputUri: 'file:///x.mp4' });
    expect(isFinished(done.status)).toBe(true);
  });

  it('records errors on failure and clears them on retry', () => {
    const failed = transition(transition(job, 'running', 2), 'failed', 3, { errorCode: 'E' });
    expect(failed.errorCode).toBe('E');
    const retried = transition(failed, 'queued', 4);
    expect(retried).toMatchObject({ status: 'queued', progress: 0, errorCode: null });
  });

  it('keeps the previous progress on failure without a patch', () => {
    const running = transition(job, 'running', 2, { progress: 0.7 });
    const failed = transition(running, 'failed', 3);
    expect(failed.progress).toBe(0.7);
    expect(failed.errorCode).toBeNull();
  });

  it('requeues a running job interrupted by the app being killed', () => {
    expect(canTransition('running', 'queued')).toBe(true);
  });

  it('rejects illegal transitions', () => {
    expect(canTransition('completed', 'running')).toBe(false);
    expect(() => transition(job, 'completed', 2)).toThrow('Illegal export job transition');
    expect(isFinished('running')).toBe(false);
    expect(isFinished('cancelled')).toBe(true);
  });
});

describe('segments', () => {
  it('keeps only ranges inside the trim, sorted, without slivers', () => {
    const segs = exportSegments({
      trim: { startMs: 1000, endMs: 10_000 },
      keep: [
        { startMs: 8000, endMs: 12_000 },
        { startMs: 0, endMs: 3000 },
        { startMs: 5000, endMs: 5000 + MIN_SEGMENT_MS - 1 },
      ],
    });
    expect(segs).toEqual([
      { startMs: 1000, endMs: 3000 },
      { startMs: 8000, endMs: 10_000 },
    ]);
  });

  it('uses the whole trim without keep ranges', () => {
    expect(exportSegments({ trim: { startMs: 0, endMs: 5000 } })).toEqual([
      { startMs: 0, endMs: 5000 },
    ]);
  });

  it('measures output length after speed', () => {
    expect(
      segmentsOutputMs(
        [
          { startMs: 0, endMs: 4000 },
          { startMs: 6000, endMs: 8000 },
        ],
        2,
      ),
    ).toBe(3000);
  });

  it('exports jump cuts and checks the platform limit on the kept length', () => {
    const keep = [
      { startMs: 0, endMs: 10_000 },
      { startMs: 20_000, endMs: 25_000 },
    ];
    const result = buildNativeJob(input({ spec: { ...SPEC, keep } }));
    expect(result.ok && result.job.segments).toEqual(keep);

    const short = buildNativeJob(
      input({
        spec: { ...SPEC, presetId: 'linkedin-square', keep: [{ startMs: 0, endMs: 1000 }] },
      }),
    );
    expect(short.ok).toBe(false);
  });

  it('rejects a spec whose kept ranges are all outside the trim', () => {
    const result = buildNativeJob(
      input({ spec: { ...SPEC, keep: [{ startMs: 40_000, endMs: 50_000 }] } }),
    );
    expect(result).toEqual({ ok: false, issues: ['trim.tooShort'] });
  });
});

describe('multicam and HDR', () => {
  it('switches crops per shot in source time', () => {
    const shots = [
      { startMs: 0, endMs: 4000, angle: 'wide' as const },
      { startMs: 4000, endMs: 9000, angle: 'close' as const },
    ];
    const result = buildNativeJob(input({ spec: { ...SPEC, multicam: { shots } } }));
    if (!result.ok) throw new Error(result.issues.join());
    expect(result.job.cropMode).toBe('step');
    expect(result.job.crop.map((k) => k.sourceTimeMs)).toEqual([0, 4000]);
    expect(result.job.crop[1]!.rect.height).toBeLessThan(result.job.crop[0]!.rect.height);
  });

  it('falls back to the static crop when the shot list is empty', () => {
    const result = buildNativeJob(input({ spec: { ...SPEC, multicam: { shots: [] } } }));
    expect(result.ok && result.job.crop).toHaveLength(1);
  });

  it('tone-maps HDR masters to SDR', () => {
    const result = buildNativeJob(input({ source: { ...MASTER_4K, isHdr: true } }));
    expect(result.ok && result.job.toneMapToSdr).toBe(true);
  });
});
