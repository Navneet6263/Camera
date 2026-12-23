import {
  aspectValue,
  CENTER,
  chooseOutputSize,
  clampRect,
  cropPixelSize,
  cropRectAt,
  displaySize,
  evenFloor,
  intersectRects,
  isRectInsideFrame,
  isValidSize,
  largestCropSize,
  panRect,
  rectCenter,
  safeZones,
  transposeRect,
  containRect,
  upscaleFactor,
} from '../geometry';

const UHD_LANDSCAPE = { width: 3840, height: 2160 };
const UHD_PORTRAIT = { width: 2160, height: 3840 };
const NINE_SIXTEEN = { width: 9, height: 16 };
const FOUR_FIVE = { width: 4, height: 5 };
const SQUARE = { width: 1, height: 1 };
const SIXTEEN_NINE = { width: 16, height: 9 };

describe('sizes and aspect', () => {
  it('validates sizes', () => {
    expect(isValidSize({ width: 1, height: 1 })).toBe(true);
    expect(isValidSize({ width: 0, height: 1 })).toBe(false);
    expect(isValidSize({ width: NaN, height: 1 })).toBe(false);
    expect(isValidSize({ width: 1, height: Infinity })).toBe(false);
  });

  it('computes aspect and rejects invalid sizes', () => {
    expect(aspectValue(SIXTEEN_NINE)).toBeCloseTo(16 / 9);
    expect(() => aspectValue({ width: 0, height: 9 })).toThrow('Invalid size');
  });

  it.each([
    [0, UHD_LANDSCAPE],
    [90, UHD_PORTRAIT],
    [180, UHD_LANDSCAPE],
    [270, UHD_PORTRAIT],
    [-90, UHD_PORTRAIT],
    [450, UHD_PORTRAIT],
  ])('applies rotation %i', (rotation, expected) => {
    expect(displaySize(UHD_LANDSCAPE, rotation)).toEqual(expected);
  });
});

describe('largestCropSize', () => {
  it('keeps full height when the source is wider', () => {
    const crop = largestCropSize(UHD_LANDSCAPE, NINE_SIXTEEN);
    expect(crop.height).toBe(1);
    expect(crop.width).toBeCloseTo(9 / 16 / (16 / 9));
  });

  it('keeps full width when the source is taller', () => {
    const crop = largestCropSize(UHD_PORTRAIT, SIXTEEN_NINE);
    expect(crop.width).toBe(1);
    expect(crop.height).toBeCloseTo(9 / 16 / (16 / 9));
  });

  it('returns the whole frame for the same aspect', () => {
    expect(largestCropSize(UHD_LANDSCAPE, SIXTEEN_NINE)).toEqual({ width: 1, height: 1 });
  });

  it('produces the target aspect in pixels', () => {
    for (const target of [NINE_SIXTEEN, FOUR_FIVE, SQUARE, SIXTEEN_NINE]) {
      for (const source of [UHD_LANDSCAPE, UHD_PORTRAIT]) {
        const rect = cropRectAt(source, target);
        const px = { width: rect.width * source.width, height: rect.height * source.height };
        expect(px.width / px.height).toBeCloseTo(aspectValue(target), 6);
      }
    }
  });
});

describe('cropRectAt and panning', () => {
  it('centres by default', () => {
    const rect = cropRectAt(UHD_LANDSCAPE, SQUARE);
    expect(rectCenter(rect).x).toBeCloseTo(0.5);
    expect(rectCenter(rect).y).toBeCloseTo(0.5);
    expect(CENTER).toEqual({ x: 0.5, y: 0.5 });
  });

  it('clamps a centre near the edge back into the frame', () => {
    const left = cropRectAt(UHD_LANDSCAPE, NINE_SIXTEEN, { x: 0, y: 0.5 });
    expect(left.x).toBe(0);
    const right = cropRectAt(UHD_LANDSCAPE, NINE_SIXTEEN, { x: 1, y: 0.5 });
    expect(right.x + right.width).toBeCloseTo(1);
    expect(isRectInsideFrame(right)).toBe(true);
  });

  it('pans by a delta and stays inside', () => {
    const rect = cropRectAt(UHD_LANDSCAPE, NINE_SIXTEEN);
    const moved = panRect(rect, { x: 0.1, y: 0.3 });
    expect(moved.x).toBeCloseTo(rect.x + 0.1);
    expect(moved.y).toBe(0);
    const far = panRect(rect, { x: 5, y: 0 });
    expect(far.x + far.width).toBeCloseTo(1);
  });

  it('clamps oversized rectangles', () => {
    expect(clampRect({ x: -1, y: 2, width: 3, height: -1 })).toEqual({
      x: 0,
      y: 1,
      width: 1,
      height: 0,
    });
  });
});

describe('pixel sizes and output selection', () => {
  it('converts a crop to pixels', () => {
    const rect = cropRectAt(UHD_LANDSCAPE, NINE_SIXTEEN);
    expect(cropPixelSize(UHD_LANDSCAPE, rect)).toEqual({ width: 1215, height: 2160 });
  });

  it('rounds down to even numbers', () => {
    expect(evenFloor(1215)).toBe(1214);
    expect(evenFloor(1080)).toBe(1080);
    expect(evenFloor(7.9)).toBe(6);
  });

  const ladder = [
    { width: 3840, height: 2160 },
    { width: 2560, height: 1440 },
    { width: 1920, height: 1080 },
  ];

  it('picks the largest ladder size without upscaling', () => {
    expect(chooseOutputSize(ladder, { width: 3840, height: 2160 })).toEqual(ladder[0]);
    expect(chooseOutputSize(ladder, { width: 3000, height: 1688 })).toEqual(ladder[1]);
    expect(chooseOutputSize(ladder, { width: 1920, height: 1080 })).toEqual(ladder[2]);
  });

  it('falls back to the smallest ladder size for small masters', () => {
    expect(chooseOutputSize(ladder, { width: 1280, height: 720 })).toEqual(ladder[2]);
  });

  it('always uses a fixed size', () => {
    const fixed = [{ width: 1080, height: 1920 }];
    expect(chooseOutputSize(fixed, { width: 607, height: 1080 })).toEqual(fixed[0]);
  });

  it('rejects an empty ladder', () => {
    expect(() => chooseOutputSize([], { width: 1, height: 1 })).toThrow('no output sizes');
  });

  it('reports the upscale factor', () => {
    expect(upscaleFactor({ width: 540, height: 960 }, { width: 1080, height: 1920 })).toBe(2);
    expect(upscaleFactor({ width: 2160, height: 3840 }, { width: 1080, height: 1920 })).toBe(0.5);
  });
});

describe('safe zones', () => {
  const zones = safeZones(UHD_LANDSCAPE, {
    reel: NINE_SIXTEEN,
    feed: FOUR_FIVE,
    square: SQUARE,
    wide: SIXTEEN_NINE,
  });

  it('draws one centred zone per aspect', () => {
    expect(Object.keys(zones)).toEqual(['reel', 'feed', 'square', 'wide']);
    expect(zones.wide).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    for (const zone of Object.values(zones)) {
      expect(rectCenter(zone).x).toBeCloseTo(0.5);
      expect(isRectInsideFrame(zone)).toBe(true);
    }
  });

  it('intersects to the narrowest zone on a landscape master', () => {
    const common = intersectRects(Object.values(zones));
    expect(common).not.toBeNull();
    expect(common?.width).toBeCloseTo(zones.reel.width);
  });

  it('handles empty and disjoint inputs', () => {
    expect(intersectRects([])).toBeNull();
    expect(
      intersectRects([
        { x: 0, y: 0, width: 0.2, height: 0.2 },
        { x: 0.5, y: 0.5, width: 0.2, height: 0.2 },
      ]),
    ).toBeNull();
  });

  it('detects rectangles outside the frame', () => {
    expect(isRectInsideFrame({ x: 0.9, y: 0, width: 0.2, height: 1 })).toBe(false);
    expect(isRectInsideFrame({ x: 0, y: 0, width: 0, height: 1 })).toBe(false);
  });
});

describe('preview helpers', () => {
  it('transposes rectangles', () => {
    expect(transposeRect({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 })).toEqual({
      x: 0.2,
      y: 0.1,
      width: 0.4,
      height: 0.3,
    });
  });

  it('fits content inside a container', () => {
    // 9:16 content in a taller 9:19.5 phone screen: full width, bars top and bottom.
    const r = containRect({ width: 900, height: 1950 }, { width: 9, height: 16 });
    expect(r.width).toBeCloseTo(900);
    expect(r.height).toBeCloseTo(1600);
    expect(r.y).toBeCloseTo(175);
    // 16:9 content in a square: full width.
    const s = containRect({ width: 1000, height: 1000 }, { width: 16, height: 9 });
    expect(s).toEqual({ x: 0, y: expect.closeTo(218.75, 5), width: 1000, height: 562.5 });
    // 1:1 content in a wide container: full height.
    const t = containRect({ width: 1600, height: 900 }, { width: 1, height: 1 });
    expect(t.height).toBeCloseTo(900);
    expect(t.x).toBeCloseTo(350);
  });
});
