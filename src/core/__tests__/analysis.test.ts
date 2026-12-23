import {
  analyzeLuma,
  clippedShare,
  gridFor,
  HISTOGRAM_BINS,
  ireToLuma,
  lumaRangeOf,
  maskRuns,
  normalizeHistogram,
  orientGrid,
  peakingMask,
  PEAK_MIN_GRADIENT,
  zebraMask,
  type LumaPlane,
} from '../capture/analysis';

function plane(
  width: number,
  height: number,
  pixel: (x: number, y: number) => number,
  padding = 0,
): LumaPlane {
  const bytesPerRow = width + padding;
  const data = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data[y * bytesPerRow + x] = pixel(x, y);
  }
  return { data, width, height, bytesPerRow };
}

describe('ireToLuma', () => {
  it('maps IRE to studio-range codes', () => {
    expect(ireToLuma(0, 'video')).toBe(16);
    expect(ireToLuma(100, 'video')).toBe(235);
    expect(ireToLuma(70, 'video')).toBeCloseTo(169.3);
  });
  it('maps IRE to full-range codes and clamps', () => {
    expect(ireToLuma(100, 'full')).toBe(255);
    expect(ireToLuma(150, 'full')).toBe(255);
    expect(ireToLuma(-5, 'full')).toBe(0);
  });
});

describe('lumaRangeOf', () => {
  it('reads the range of 8-bit YUV formats only', () => {
    expect(lumaRangeOf('yuv-420-8-bit-video')).toBe('video');
    expect(lumaRangeOf('yuv-420-8-bit-full')).toBe('full');
    expect(lumaRangeOf('yuv-420-10-bit-video')).toBeNull();
    expect(lumaRangeOf('rgb-bgra-8-bit')).toBeNull();
    expect(lumaRangeOf('private')).toBeNull();
  });
});

describe('gridFor', () => {
  it('puts more cells along the longer side', () => {
    expect(gridFor(640, 360)).toEqual({ cols: 32, rows: 18 });
    expect(gridFor(360, 640)).toEqual({ cols: 18, rows: 32 });
  });
});

describe('analyzeLuma', () => {
  it('builds a histogram of the sampled pixels', () => {
    const p = plane(64, 36, () => 200);
    const a = analyzeLuma(p, 235, 4);
    expect(a.histogram).toHaveLength(HISTOGRAM_BINS);
    // 15 sampled columns x 8 sampled rows (the last step needs a neighbour).
    expect(a.histogram[25]).toBe(15 * 8);
    expect(a.histogram.reduce((s, h) => s + h, 0)).toBe(15 * 8);
  });

  it('marks cells at or above the zebra level and ignores row padding', () => {
    const p = plane(64, 36, (x) => (x < 32 ? 250 : 50), 16);
    const a = analyzeLuma(p, 235, 2);
    expect(a.grid).toEqual({ cols: 32, rows: 18 });
    expect(a.zebra[0]).toBe(1);
    expect(a.zebra[31]).toBe(0);
  });

  it('measures edges where the image changes', () => {
    const p = plane(64, 36, (x) => (x % 2 === 0 ? 0 : 255));
    const sharp = analyzeLuma(p, 255, 1);
    const flat = analyzeLuma(
      plane(64, 36, () => 128),
      255,
      1,
    );
    expect(sharp.edges[0]).toBeGreaterThan(100);
    expect(flat.edges.every((e) => e === 0)).toBe(true);
  });

  it('samples every ANALYSIS_SAMPLE_STEP pixels by default', () => {
    const a = analyzeLuma(
      plane(64, 36, () => 10),
      255,
    );
    expect(a.histogram[1]).toBe(15 * 8);
  });

  it('leaves cells without samples at zero', () => {
    const a = analyzeLuma(
      plane(64, 36, () => 255),
      0,
      16,
    );
    expect(a.zebra.some((z) => z === 0)).toBe(true);
    expect(a.edges.every((e) => e === 0)).toBe(true);
  });
});

describe('masks and histogram helpers', () => {
  it('zebraMask uses the minimum share', () => {
    expect(zebraMask([0, 0.2, 0.25, 1])).toEqual([false, false, true, true]);
    expect(zebraMask([0.1], 0.05)).toEqual([true]);
  });

  it('peakingMask keeps the sharpest cells above the floor', () => {
    expect(peakingMask([10, 50, 100, 59, 60])).toEqual([false, false, true, false, true]);
    // A flat frame never peaks.
    expect(peakingMask([1, 2, PEAK_MIN_GRADIENT - 1])).toEqual([false, false, false]);
    expect(peakingMask([20, 30], 0.5, 0)).toEqual([true, true]);
  });

  it('normalizeHistogram scales to the tallest bin', () => {
    expect(normalizeHistogram([0, 5, 10])).toEqual([0, 0.5, 1]);
    expect(normalizeHistogram([0, 0])).toEqual([0, 0]);
  });

  it('clippedShare is the share in the top bin', () => {
    expect(clippedShare([3, 0, 1])).toBe(0.25);
    expect(clippedShare([0, 0])).toBe(0);
  });
});

describe('orientGrid', () => {
  // Buffer grid, 3 columns x 2 rows:
  // a b c
  // d e f
  const values = ['a', 'b', 'c', 'd', 'e', 'f'];
  const grid = { cols: 3, rows: 2 };

  it('keeps an upright buffer as is', () => {
    expect(orientGrid(values, grid, 'up', false)).toEqual({ values, grid });
  });

  it('turns a buffer rotated clockwise back counter-clockwise', () => {
    // Counter-clockwise turn of the buffer: c f / b e / a d
    expect(orientGrid(values, grid, 'right', false)).toEqual({
      values: ['c', 'f', 'b', 'e', 'a', 'd'],
      grid: { cols: 2, rows: 3 },
    });
  });

  it('turns a buffer rotated counter-clockwise back clockwise', () => {
    // Clockwise turn: d a / e b / f c
    expect(orientGrid(values, grid, 'left', false)).toEqual({
      values: ['d', 'a', 'e', 'b', 'f', 'c'],
      grid: { cols: 2, rows: 3 },
    });
  });

  it('turns an upside-down buffer by 180 degrees', () => {
    expect(orientGrid(values, grid, 'down', false).values).toEqual(['f', 'e', 'd', 'c', 'b', 'a']);
  });

  it('mirrors left and right', () => {
    expect(orientGrid(values, grid, 'up', true).values).toEqual(['c', 'b', 'a', 'f', 'e', 'd']);
  });
});

describe('maskRuns', () => {
  it('joins marked neighbours per row', () => {
    const mask = [true, true, false, true, false, false, true, true];
    expect(maskRuns(mask, { cols: 4, rows: 2 })).toEqual([
      { row: 0, col: 0, length: 2 },
      { row: 0, col: 3, length: 1 },
      { row: 1, col: 2, length: 2 },
    ]);
    expect(maskRuns([false, false], { cols: 2, rows: 1 })).toEqual([]);
  });
});
