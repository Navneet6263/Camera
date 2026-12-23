/**
 * Crop and framing math. All crop rectangles are normalised (0..1) against the
 * DISPLAYED source frame (after rotation), so they are independent of the
 * master resolution and identical on Android and iOS.
 */
import type { NormalizedRect } from './engine/contract';
import type { Size } from './presets';

export interface Point {
  x: number;
  y: number;
}

export const CENTER: Readonly<Point> = Object.freeze({ x: 0.5, y: 0.5 });

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function isValidSize(size: Size): boolean {
  return (
    Number.isFinite(size.width) && Number.isFinite(size.height) && size.width > 0 && size.height > 0
  );
}

export function aspectValue(size: Size): number {
  if (!isValidSize(size)) {
    throw new Error(`Invalid size ${size.width}x${size.height}`);
  }
  return size.width / size.height;
}

/** Size as the viewer sees it, applying the container rotation. */
export function displaySize(stored: Size, rotationDegrees: number): Size {
  const quarterTurns = ((Math.round(rotationDegrees / 90) % 4) + 4) % 4;
  return quarterTurns % 2 === 1
    ? { width: stored.height, height: stored.width }
    : { width: stored.width, height: stored.height };
}

/**
 * Width and height (normalised) of the largest crop with `targetAspect`
 * that fits inside a frame with `sourceAspect`.
 */
export function largestCropSize(source: Size, target: Size): { width: number; height: number } {
  const s = aspectValue(source);
  const t = aspectValue(target);
  if (s > t) {
    // Source is wider: keep full height, trim the sides.
    return { width: t / s, height: 1 };
  }
  // Source is taller (or equal): keep full width, trim top and bottom.
  return { width: 1, height: s / t };
}

/** Keeps a rectangle of the given size fully inside the frame. */
export function clampRect(rect: NormalizedRect): NormalizedRect {
  const width = clamp(rect.width, 0, 1);
  const height = clamp(rect.height, 0, 1);
  return {
    x: clamp(rect.x, 0, 1 - width),
    y: clamp(rect.y, 0, 1 - height),
    width,
    height,
  };
}

/**
 * The largest crop of `target` aspect, centred on `center` (normalised),
 * pushed back inside the frame when the centre is near an edge.
 */
export function cropRectAt(source: Size, target: Size, center: Point = CENTER): NormalizedRect {
  const { width, height } = largestCropSize(source, target);
  return clampRect({
    x: center.x - width / 2,
    y: center.y - height / 2,
    width,
    height,
  });
}

export function rectCenter(rect: NormalizedRect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** Moves a crop by a drag delta (normalised), staying inside the frame. */
export function panRect(rect: NormalizedRect, delta: Point): NormalizedRect {
  return clampRect({ ...rect, x: rect.x + delta.x, y: rect.y + delta.y });
}

/** Pixel size of a normalised crop on a source of `display` size. */
export function cropPixelSize(display: Size, rect: NormalizedRect): Size {
  return {
    width: Math.round(display.width * rect.width),
    height: Math.round(display.height * rect.height),
  };
}

/** Rounds down to an even number; video encoders need even dimensions. */
export function evenFloor(value: number): number {
  const floored = Math.floor(value);
  return floored - (floored % 2);
}

/**
 * Picks the output size. Fixed presets (one size) always use it, scaling up if
 * needed to meet the platform spec. Ladder presets pick the largest size the
 * crop can fill without upscaling, else the smallest size in the ladder.
 * `sizes` must be sorted largest first.
 */
export function chooseOutputSize(sizes: readonly Size[], crop: Size): Size {
  if (sizes.length === 0) {
    throw new Error('Preset has no output sizes');
  }
  // Non-empty was checked above, so the last element exists.
  const smallest = sizes[sizes.length - 1] as Size;
  if (sizes.length === 1) {
    return smallest;
  }
  return sizes.find((s) => s.width <= crop.width && s.height <= crop.height) ?? smallest;
}

/** Upscale factor (>1 means the crop has fewer pixels than the output). */
export function upscaleFactor(crop: Size, output: Size): number {
  return Math.max(output.width / crop.width, output.height / crop.height);
}

/**
 * Safe-zone rectangles for the capture overlay: the centred largest crop of
 * each aspect inside the preview frame, so all of them can be drawn at once.
 */
export function safeZones<T extends string>(
  frame: Size,
  aspects: Readonly<Record<T, Size>>,
): Record<T, NormalizedRect> {
  const result = {} as Record<T, NormalizedRect>;
  for (const key of Object.keys(aspects) as T[]) {
    result[key] = cropRectAt(frame, aspects[key]);
  }
  return result;
}

/** Intersection of rectangles: the area that is inside every safe zone. */
export function intersectRects(rects: readonly NormalizedRect[]): NormalizedRect | null {
  if (rects.length === 0) {
    return null;
  }
  let left = 0;
  let top = 0;
  let right = 1;
  let bottom = 1;
  for (const r of rects) {
    left = Math.max(left, r.x);
    top = Math.max(top, r.y);
    right = Math.min(right, r.x + r.width);
    bottom = Math.min(bottom, r.y + r.height);
  }
  if (right <= left || bottom <= top) {
    return null;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function isRectInsideFrame(rect: NormalizedRect, epsilon = 1e-9): boolean {
  return (
    rect.x >= -epsilon &&
    rect.y >= -epsilon &&
    rect.width > 0 &&
    rect.height > 0 &&
    rect.x + rect.width <= 1 + epsilon &&
    rect.y + rect.height <= 1 + epsilon
  );
}

/**
 * Swaps the axes of a normalised rectangle. Centred rectangles (safe zones)
 * look the same after a quarter turn in either direction, so this maps zones
 * of a landscape recording onto a portrait preview and back.
 */
export function transposeRect(rect: NormalizedRect): NormalizedRect {
  return { x: rect.y, y: rect.x, width: rect.height, height: rect.width };
}

/** Rectangle (in container pixels) of content with `aspect`, fitted inside `container` ('contain'). */
export function containRect(
  container: Size,
  aspect: Size,
): { x: number; y: number; width: number; height: number } {
  const scale = Math.min(container.width / aspect.width, container.height / aspect.height);
  const width = aspect.width * scale;
  const height = aspect.height * scale;
  return { x: (container.width - width) / 2, y: (container.height - height) / 2, width, height };
}
