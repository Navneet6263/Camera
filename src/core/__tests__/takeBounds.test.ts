import type { LoudnessEnvelope } from '../engine/contract';
import { DEFAULT_SILENCE_OPTIONS, takeBounds } from '../smart/audio';

const W = 50;
/** Builds an envelope from [dB, milliseconds] pieces. */
function env(...pieces: [number, number][]): LoudnessEnvelope {
  const levelsDb = pieces.flatMap(([db, ms]) => Array<number>(ms / W).fill(db));
  return { windowMs: W, levelsDb };
}
const QUIET = -60;
const VOICE = -20;
const pad = DEFAULT_SILENCE_OPTIONS.padMs;

describe('takeBounds', () => {
  it('cuts the quiet walk away and back, keeping a little air', () => {
    // 4 s walking away, 10 s talking, 5 s walking back.
    const e = env([QUIET, 4000], [VOICE, 10000], [QUIET, 5000]);
    expect(takeBounds(e, 19000)).toEqual({ startMs: 4000 - pad, endMs: 14000 + pad });
  });

  it('ignores a short thud from putting the phone down and picking it up', () => {
    const e = env([VOICE, 200], [QUIET, 3000], [VOICE, 6000], [QUIET, 3000], [VOICE, 300]);
    expect(takeBounds(e, 12500)).toEqual({ startMs: 3200 - pad, endMs: 9200 + pad });
  });

  it('keeps speech pauses inside the take', () => {
    const e = env([QUIET, 2000], [VOICE, 2000], [QUIET, 1500], [VOICE, 2000], [QUIET, 2000]);
    expect(takeBounds(e, 9500)).toEqual({ startMs: 2000 - pad, endMs: 7500 + pad });
  });

  it('clamps to the clip and uses the shorter of envelope and duration', () => {
    const e = env([VOICE, 3000]);
    expect(takeBounds(e, 2000)).toEqual({ startMs: 0, endMs: 2000 });
  });

  it('cuts nothing when there is no sustained sound', () => {
    expect(takeBounds(env([QUIET, 5000]), 5000)).toBeNull();
    expect(takeBounds(env([VOICE, 200], [QUIET, 3000]), 3200)).toBeNull();
  });
});
