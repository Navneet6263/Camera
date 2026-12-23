import type { LoudnessEnvelope, MediaInfo } from '../engine/contract';
import { planEditorExport, shotsForPart, type EditorChoices } from '../smart/editorPlan';

const SOURCE: MediaInfo = {
  uri: 'file:///m.mp4',
  durationMs: 20_000,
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

// 100 ms windows: speech, then 2 s of silence (6..8 s), then speech.
const ENVELOPE: LoudnessEnvelope = {
  windowMs: 100,
  levelsDb: Array.from({ length: 200 }, (_, i) => (i >= 60 && i < 80 ? -60 : -12)),
};

const base: EditorChoices = {
  source: SOURCE,
  presetIds: ['instagram-reel', 'youtube'],
  trim: { startMs: 0, endMs: 20_000 },
  speed: 1,
  cropCenters: { 'instagram-reel': { x: 0.3, y: 0.5 } },
  envelope: null,
  removeSilences: false,
  multicam: false,
  splitLongClips: false,
};

describe('planEditorExport', () => {
  it('applies the crop centre per platform', () => {
    const plan = planEditorExport(base);
    expect(plan.variants.map((v) => v.spec.cropCenter)).toEqual([
      { x: 0.3, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ]);
    expect(plan.variants[0]?.spec.keep).toBeUndefined();
    expect(plan.variants[0]?.spec.multicam).toBeUndefined();
  });

  it('removes silences as jump cuts, keeping padding next to speech', () => {
    const plan = planEditorExport({ ...base, envelope: ENVELOPE, removeSilences: true });
    expect(plan.variants[0]?.spec.keep).toEqual([
      { startMs: 0, endMs: 6150 },
      { startMs: 7850, endMs: 20_000 },
    ]);
  });

  it('ignores silence removal until the audio is analysed', () => {
    const plan = planEditorExport({ ...base, removeSilences: true });
    expect(plan.variants[0]?.spec.keep).toBeUndefined();
  });

  it('adds multi-cam shots that cut at the pause', () => {
    const plan = planEditorExport({
      ...base,
      envelope: ENVELOPE,
      multicam: true,
      subject: { x: 0.4, y: 0.2, width: 0.2, height: 0.3 },
    });
    const mc = plan.variants[0]?.spec.multicam;
    expect(mc?.subject).toEqual({ x: 0.4, y: 0.2, width: 0.2, height: 0.3 });
    expect(mc?.shots.some((s) => s.endMs === 7000)).toBe(true);
    expect(planEditorExport({ ...base, multicam: true }).variants[0]?.spec.multicam?.subject).toBe(
      undefined,
    );
  });
});

describe('shotsForPart', () => {
  it('works in source time inside the part', () => {
    const shots = shotsForPart({ startMs: 10_000, endMs: 20_000 }, [5000, 14_000, 25_000]);
    expect(shots[0]?.startMs).toBe(10_000);
    expect(shots.at(-1)?.endMs).toBe(20_000);
    expect(shots[0]?.endMs).toBe(14_000);
  });
});
