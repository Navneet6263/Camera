/**
 * Multi-view monitor: one camera stream shown as several framings at once
 * (for example 9:16 and 16:9), so a single take is framed for every platform
 * while shooting. Native code draws each viewport; this decides what goes where.
 *
 * Coordinates: `source` rects are normalised to the upright preview frame in the
 * phone's natural (portrait) orientation; `dest` rects are normalised to the view,
 * top-left origin. Both are what the GPU renderer needs, nothing more.
 */
import type { NormalizedRect } from '../engine/contract';
import { cropRectAt } from '../geometry';
import type { Size } from '../presets';
import { SHOT_SIZES, virtualAngles, type ShotSize } from '../multicam/angles';

export type MonitorLayout = 'single' | 'pip' | 'split' | 'angles';
export const MONITOR_LAYOUTS: readonly MonitorLayout[] = ['single', 'pip', 'split', 'angles'];

export interface Viewport {
  /** 'main', 'primary', 'secondary' or a shot size; used for labels. */
  id: 'main' | 'primary' | 'secondary' | ShotSize;
  source: NormalizedRect;
  dest: NormalizedRect;
}

export interface MonitorInput {
  /** View size in layout pixels. */
  view: Size;
  /** Upright preview frame in the phone's natural orientation, in pixels. */
  natural: Size;
  /** Clockwise phone rotation from portrait: 0, 90, 180 or 270. */
  deviceDegrees: number;
  layout: MonitorLayout;
  /** Aspect of the big framing (e.g. 9:16) and of the second one (e.g. 16:9). */
  primary: Size;
  secondary: Size;
  /** Normalised view area left free by the controls (top and bottom edges). */
  area: { top: number; bottom: number };
}

const FULL: NormalizedRect = { x: 0, y: 0, width: 1, height: 1 };

/** The rect after turning the picture `quarterTurns` × 90° clockwise. */
export function rotateRectCw(rect: NormalizedRect, quarterTurns: number): NormalizedRect {
  let r = rect;
  for (let i = 0; i < ((quarterTurns % 4) + 4) % 4; i++) {
    r = { x: 1 - r.y - r.height, y: r.x, width: r.height, height: r.width };
  }
  return r;
}

/** Size of the recorded picture as players show it, for a phone rotation. */
export function displayFrame(natural: Size, deviceDegrees: number): Size {
  return deviceDegrees % 180 === 0 ? natural : { width: natural.height, height: natural.width };
}

/** A crop given in display coordinates, moved into natural preview coordinates. */
export function toNatural(rect: NormalizedRect, deviceDegrees: number): NormalizedRect {
  return rotateRectCw(rect, (4 - Math.round(deviceDegrees / 90)) % 4);
}

/** Largest rect of `content` pixel aspect inside `box` (normalised to `view`), centred. */
export function fitInBox(content: Size, box: NormalizedRect, view: Size): NormalizedRect {
  const boxW = box.width * view.width;
  const boxH = box.height * view.height;
  const scale = Math.min(boxW / content.width, boxH / content.height);
  const w = (content.width * scale) / view.width;
  const h = (content.height * scale) / view.height;
  return { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h };
}

/** Pixel size of a natural-coordinate crop. */
function pixels(natural: Size, r: NormalizedRect): Size {
  return { width: r.width * natural.width, height: r.height * natural.height };
}

/** Centre crop of an aspect, in natural preview coordinates. */
export function framingCrop(natural: Size, deviceDegrees: number, aspect: Size): NormalizedRect {
  return toNatural(cropRectAt(displayFrame(natural, deviceDegrees), aspect), deviceDegrees);
}

/** Share of the free area the PiP window and the angle tiles take. */
const PIP_BOX = { width: 0.58, height: 0.24 };
const TILE_BOX_HEIGHT = 0.17;
const GAP = 0.01;

export function monitorViewports(input: MonitorInput): Viewport[] {
  const { view, natural, deviceDegrees: deg, area } = input;
  if (!(view.width > 0 && view.height > 0 && natural.width > 0 && natural.height > 0)) return [];
  const port = (id: Viewport['id'], source: NormalizedRect, box: NormalizedRect): Viewport => ({
    id,
    source,
    dest: fitInBox(pixels(natural, source), box, view),
  });
  const primary = framingCrop(natural, deg, input.primary);
  const secondary = framingCrop(natural, deg, input.secondary);
  const free = { x: 0, y: area.top, width: 1, height: Math.max(0, area.bottom - area.top) };

  switch (input.layout) {
    case 'single':
      return [port('main', FULL, FULL)];
    case 'pip': {
      const box = {
        x: 1 - PIP_BOX.width - GAP,
        y: area.bottom - PIP_BOX.height - GAP,
        width: PIP_BOX.width,
        height: PIP_BOX.height,
      };
      return [port('primary', primary, FULL), port('secondary', secondary, box)];
    }
    case 'split': {
      const topH = free.height * 0.58;
      return [
        port('primary', primary, { ...free, height: topH - GAP }),
        port('secondary', secondary, { ...free, y: free.y + topH, height: free.height - topH }),
      ];
    }
    case 'angles': {
      const display = displayFrame(natural, deg);
      // Output size only limits how far the close-up may zoom; 1080 p is the common target.
      const output =
        input.primary.width < input.primary.height
          ? { width: 1080, height: 1920 }
          : { width: 1920, height: 1080 };
      const angles = virtualAngles({ master: display, aspect: input.primary, output });
      const w = (1 - GAP * 4) / SHOT_SIZES.length;
      const tiles = SHOT_SIZES.map((shot, i) =>
        port(shot, toNatural(angles[shot], deg), {
          x: GAP + i * (w + GAP),
          y: area.bottom - TILE_BOX_HEIGHT - GAP,
          width: w,
          height: TILE_BOX_HEIGHT,
        }),
      );
      return [port('main', FULL, FULL), ...tiles];
    }
  }
}

/** Next layout when the user taps the layout button. */
export function nextLayout(layout: MonitorLayout): MonitorLayout {
  const i = MONITOR_LAYOUTS.indexOf(layout);
  return MONITOR_LAYOUTS[(i + 1) % MONITOR_LAYOUTS.length] as MonitorLayout;
}
