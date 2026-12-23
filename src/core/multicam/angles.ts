/**
 * Virtual camera angles: one high-resolution master gives a wide, a medium and
 * a close-up "camera" for every output aspect, like a multi-camera shoot.
 */
import type { NormalizedRect } from '../engine/contract';
import { clampRect, cropRectAt, largestCropSize } from '../geometry';
import type { Size } from '../presets';

export type ShotSize = 'wide' | 'medium' | 'close';
export const SHOT_SIZES: readonly ShotSize[] = ['wide', 'medium', 'close'];

/**
 * Share of the crop height the subject box should fill. Close-up framing puts
 * a face at about 40 % of the frame height, a medium shot at about 20 %.
 * These are framing conventions, tunable by the user later.
 */
export const SUBJECT_FILL: Readonly<Record<Exclude<ShotSize, 'wide'>, number>> = {
  medium: 0.2,
  close: 0.4,
};

/** Without a detected subject, tighter shots scale the widest crop by these. */
export const CENTER_SCALE: Readonly<Record<Exclude<ShotSize, 'wide'>, number>> = {
  medium: 0.7,
  close: 0.5,
};

/**
 * Largest upscale we accept from crop pixels to output pixels. Beyond this the
 * close-up gets visibly soft, so the crop is widened instead.
 */
export const MAX_UPSCALE = 1.5;

export interface AngleInput {
  /** Displayed master size in pixels. */
  master: Size;
  /** Output aspect, e.g. 9:16. */
  aspect: Size;
  /** Output size in pixels, used to limit upscaling. */
  output: Size;
  /** Subject (face or person) box, normalised to the master frame. */
  subject?: NormalizedRect;
}

/** Smallest normalised crop height that stays within MAX_UPSCALE. */
export function minCropHeight(master: Size, output: Size): number {
  return Math.min(1, output.height / MAX_UPSCALE / master.height);
}

/**
 * Crop of the given aspect and normalised height, placed so the subject sits
 * on the upper third (head-room rule) and centred horizontally.
 */
function cropAround(
  master: Size,
  aspect: Size,
  height: number,
  focus: { x: number; y: number },
  upperThird: boolean,
): NormalizedRect {
  const largest = largestCropSize(master, aspect);
  const h = Math.min(height, largest.height);
  const w = (largest.width / largest.height) * h;
  const y = upperThird ? focus.y - h / 3 : focus.y - h / 2;
  return clampRect({ x: focus.x - w / 2, y, width: w, height: h });
}

/** All three angles for one output aspect. */
export function virtualAngles(input: AngleInput): Record<ShotSize, NormalizedRect> {
  const { master, aspect, output, subject } = input;
  const minH = minCropHeight(master, output);
  if (!subject) {
    const wide = cropRectAt(master, aspect);
    const centre = { x: 0.5, y: 0.5 };
    return {
      wide,
      medium: cropAround(
        master,
        aspect,
        Math.max(wide.height * CENTER_SCALE.medium, minH),
        centre,
        false,
      ),
      close: cropAround(
        master,
        aspect,
        Math.max(wide.height * CENTER_SCALE.close, minH),
        centre,
        false,
      ),
    };
  }
  const focus = { x: subject.x + subject.width / 2, y: subject.y + subject.height / 2 };
  const wide = cropRectAt(master, aspect, { x: focus.x, y: 0.5 });
  const heightFor = (fill: number) => Math.max(subject.height / fill, minH);
  return {
    wide,
    medium: cropAround(master, aspect, heightFor(SUBJECT_FILL.medium), focus, true),
    close: cropAround(master, aspect, heightFor(SUBJECT_FILL.close), focus, true),
  };
}
