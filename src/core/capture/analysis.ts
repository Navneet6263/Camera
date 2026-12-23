/**
 * Exposure and focus aids computed from the camera's luma (Y) plane:
 * histogram, zebra stripes and focus peaking.
 *
 * Every function here is a worklet so the camera frame thread can call it
 * directly. The 'worklet' directive is a plain string outside that thread,
 * so the same code runs unchanged in Jest.
 */

/** Zebra levels offered, in IRE: 70 for skin tones, 95 near clipping, 100 clipped. */
export const ZEBRA_LEVELS_IRE = [70, 95, 100] as const;
export type ZebraLevel = (typeof ZEBRA_LEVELS_IRE)[number];

/** 'video' = studio range (luma 16..235, ITU-R BT.601/709); 'full' = 0..255. */
export type LumaRange = 'video' | 'full';

export const HISTOGRAM_BINS = 32;

/** Analysis grid in the frame buffer's own orientation. */
export interface GridSize {
  cols: number;
  rows: number;
}

/** Cells along the frame's longer and shorter side (roughly square cells for 16:9). */
export const ANALYSIS_GRID_LONG = 32;
export const ANALYSIS_GRID_SHORT = 18;

/** Read every n-th pixel in both directions; enough detail for an overlay. */
export const ANALYSIS_SAMPLE_STEP = 4;

/** Analyse a few times per second; the overlay does not need every frame. */
export const ANALYSIS_INTERVAL_MS = 120;

/**
 * Tuning values for the overlays (not measurements): a cell shows zebra when at
 * least this share of it is at or above the level, and peaking when its edge
 * strength is at least PEAK_SHARE of the sharpest cell and above a floor that
 * keeps sensor noise in flat, defocused frames from lighting up.
 */
export const ZEBRA_MIN_SHARE = 0.25;
export const PEAK_SHARE = 0.6;
export const PEAK_MIN_GRADIENT = 10;

/** 8-bit luma code for an IRE level in the given range. */
export function ireToLuma(ire: number, range: LumaRange): number {
  'worklet';
  const clamped = Math.min(100, Math.max(0, ire));
  return range === 'video' ? 16 + (clamped * 219) / 100 : (clamped * 255) / 100;
}

/** Range from a VisionCamera pixel format name, or null when it is not 8-bit YUV. */
export function lumaRangeOf(pixelFormat: string): LumaRange | null {
  'worklet';
  if (!pixelFormat.startsWith('yuv-') || !pixelFormat.includes('-8-bit-')) return null;
  return pixelFormat.endsWith('-full') ? 'full' : 'video';
}

/** Grid with more cells along the longer side of the buffer. */
export function gridFor(width: number, height: number): GridSize {
  'worklet';
  return width >= height
    ? { cols: ANALYSIS_GRID_LONG, rows: ANALYSIS_GRID_SHORT }
    : { cols: ANALYSIS_GRID_SHORT, rows: ANALYSIS_GRID_LONG };
}

export interface LumaPlane {
  data: Uint8Array;
  width: number;
  height: number;
  bytesPerRow: number;
}

export interface LumaAnalysis {
  /** Sample counts per bin, darkest first. */
  histogram: number[];
  /** Per cell, row by row: share of samples at or above the zebra level (0..1). */
  zebra: number[];
  /** Per cell: mean absolute luma difference to the right and lower neighbour. */
  edges: number[];
  grid: GridSize;
}

/** One pass over the sampled pixels; cost grows with (width / step) x (height / step). */
export function analyzeLuma(
  plane: LumaPlane,
  zebraLuma: number,
  step: number = ANALYSIS_SAMPLE_STEP,
): LumaAnalysis {
  'worklet';
  const { data, width, height, bytesPerRow } = plane;
  const grid = gridFor(width, height);
  const cells = grid.cols * grid.rows;
  const histogram = new Array<number>(HISTOGRAM_BINS).fill(0);
  const over = new Array<number>(cells).fill(0);
  const edgeSum = new Array<number>(cells).fill(0);
  const count = new Array<number>(cells).fill(0);
  const binWidth = 256 / HISTOGRAM_BINS;

  for (let y = 0; y + step < height; y += step) {
    const row = y * bytesPerRow;
    const below = (y + step) * bytesPerRow;
    const cellRow = Math.floor((y * grid.rows) / height) * grid.cols;
    for (let x = 0; x + step < width; x += step) {
      const v = data[row + x]!;
      const dx = Math.abs(data[row + x + step]! - v);
      const dy = Math.abs(data[below + x]! - v);
      const cell = cellRow + Math.floor((x * grid.cols) / width);
      histogram[Math.floor(v / binWidth)]! += 1;
      if (v >= zebraLuma) over[cell]! += 1;
      edgeSum[cell]! += dx + dy;
      count[cell]! += 1;
    }
  }

  const zebra = new Array<number>(cells);
  const edges = new Array<number>(cells);
  for (let i = 0; i < cells; i++) {
    const n = count[i]!;
    zebra[i] = n === 0 ? 0 : over[i]! / n;
    edges[i] = n === 0 ? 0 : edgeSum[i]! / n;
  }
  return { histogram, zebra, edges, grid };
}

/** Cells to stripe for zebra. */
export function zebraMask(zebra: readonly number[], minShare = ZEBRA_MIN_SHARE): boolean[] {
  'worklet';
  return zebra.map((share) => share >= minShare);
}

/** Cells to highlight as in focus: the sharpest areas of this frame. */
export function peakingMask(
  edges: readonly number[],
  share = PEAK_SHARE,
  floor = PEAK_MIN_GRADIENT,
): boolean[] {
  'worklet';
  let max = 0;
  for (const e of edges) if (e > max) max = e;
  const threshold = Math.max(max * share, floor);
  return edges.map((e) => e >= threshold);
}

/** Bars from 0..1, relative to the tallest bin. */
export function normalizeHistogram(histogram: readonly number[]): number[] {
  'worklet';
  let max = 0;
  for (const h of histogram) if (h > max) max = h;
  return histogram.map((h) => (max === 0 ? 0 : h / max));
}

/** Share of samples in the top bin: a quick "clipping" signal. */
export function clippedShare(histogram: readonly number[]): number {
  'worklet';
  let total = 0;
  for (const h of histogram) total += h;
  return total === 0 ? 0 : histogram[histogram.length - 1]! / total;
}

export type BufferOrientation = 'up' | 'right' | 'down' | 'left';

export interface OrientedGrid<T> {
  values: T[];
  grid: GridSize;
}

/**
 * Turns a grid read in buffer orientation into display orientation.
 * 'right' means the buffer is rotated +90° (clockwise) relative to upright, so it
 * is turned back counter-clockwise; 'left' the other way; 'down' by 180°.
 * Mirroring flips left and right after the rotation.
 */
export function orientGrid<T>(
  values: readonly T[],
  grid: GridSize,
  orientation: BufferOrientation,
  mirrored: boolean,
): OrientedGrid<T> {
  'worklet';
  const { cols, rows } = grid;
  const turned = orientation === 'right' || orientation === 'left';
  const out: GridSize = turned ? { cols: rows, rows: cols } : { cols, rows };
  const result = new Array<T>(values.length);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let oc = c;
      let or = r;
      if (orientation === 'right') {
        oc = r;
        or = cols - 1 - c;
      } else if (orientation === 'left') {
        oc = rows - 1 - r;
        or = c;
      } else if (orientation === 'down') {
        oc = cols - 1 - c;
        or = rows - 1 - r;
      }
      if (mirrored) oc = out.cols - 1 - oc;
      result[or * out.cols + oc] = values[r * cols + c] as T;
    }
  }
  return { values: result, grid: out };
}

export interface MaskRun {
  row: number;
  col: number;
  length: number;
}

/** Joins neighbouring marked cells in a row, so the overlay draws fewer views. */
export function maskRuns(mask: readonly boolean[], grid: GridSize): MaskRun[] {
  'worklet';
  const runs: MaskRun[] = [];
  for (let row = 0; row < grid.rows; row++) {
    let start = -1;
    for (let col = 0; col <= grid.cols; col++) {
      const on = col < grid.cols && mask[row * grid.cols + col] === true;
      if (on && start < 0) start = col;
      if (!on && start >= 0) {
        runs.push({ row, col: start, length: col - start });
        start = -1;
      }
    }
  }
  return runs;
}
