import { useEffect } from 'react';
import {
  CommonResolutions,
  useFrameOutput,
  type CameraFrameOutput,
  type Frame,
} from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';

import {
  analyzeLuma,
  ANALYSIS_INTERVAL_MS,
  clippedShare,
  ireToLuma,
  lumaRangeOf,
  normalizeHistogram,
  orientGrid,
  peakingMask,
  zebraMask,
  type GridSize,
} from '@/core';

/** What the overlay draws; masks are already in display orientation. */
export interface AidsFrame {
  grid: GridSize;
  zebra: boolean[] | null;
  peaking: boolean[] | null;
  histogram: number[] | null;
  /** Share of samples in the brightest histogram bin. */
  clipped: number;
}

export type AidsResult = { kind: 'frame'; frame: AidsFrame } | { kind: 'unsupported' };

interface Props {
  /** Zebra level in IRE, or null when zebra is off. */
  zebraIre: number | null;
  peaking: boolean;
  histogram: boolean;
  onOutput: (output: CameraFrameOutput | null) => void;
  onResult: (result: AidsResult) => void;
}

interface AnalyzerGlobal {
  __shootOnceLastAnalysis?: number;
}

/**
 * Adds a small YUV frame output to the session while an aid is on and analyses
 * a few frames per second on the camera's frame thread. Mounted only when needed,
 * so the camera pipeline is untouched when the aids are off.
 */
export function FrameAnalyzer({ zebraIre, peaking, histogram, onOutput, onResult }: Props) {
  const output = useFrameOutput({
    targetResolution: CommonResolutions.VGA_16_9,
    pixelFormat: 'yuv',
    dropFramesWhileBusy: true,
    onFrameDropped: () => undefined,
    onFrame: (frame: Frame) => {
      'worklet';
      const g = globalThis as unknown as AnalyzerGlobal;
      const now = Date.now();
      if (now - (g.__shootOnceLastAnalysis ?? 0) < ANALYSIS_INTERVAL_MS) {
        frame.dispose();
        return;
      }
      g.__shootOnceLastAnalysis = now;
      try {
        const range = frame.isPlanar ? lumaRangeOf(frame.pixelFormat) : null;
        const plane = range ? frame.getPlanes()[0] : undefined;
        if (!range || !plane) {
          scheduleOnRN(onResult, { kind: 'unsupported' });
          return;
        }
        const zebraLuma = zebraIre === null ? 256 : ireToLuma(zebraIre, range);
        const a = analyzeLuma(
          {
            data: new Uint8Array(plane.getPixelBuffer()),
            width: plane.width,
            height: plane.height,
            bytesPerRow: plane.bytesPerRow,
          },
          zebraLuma,
        );
        const zebra = zebraIre === null ? null : zebraMask(a.zebra);
        const focus = peaking ? peakingMask(a.edges) : null;
        const turnedZebra = zebra && orientGrid(zebra, a.grid, frame.orientation, frame.isMirrored);
        const turnedFocus = focus && orientGrid(focus, a.grid, frame.orientation, frame.isMirrored);
        const grid = (turnedZebra ?? turnedFocus)?.grid ?? a.grid;
        scheduleOnRN(onResult, {
          kind: 'frame',
          frame: {
            grid,
            zebra: turnedZebra?.values ?? null,
            peaking: turnedFocus?.values ?? null,
            histogram: histogram ? normalizeHistogram(a.histogram) : null,
            clipped: clippedShare(a.histogram),
          },
        });
      } finally {
        frame.dispose();
      }
    },
  });

  useEffect(() => {
    onOutput(output);
    return () => onOutput(null);
  }, [output, onOutput]);

  return null;
}
