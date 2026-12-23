import { useMemo, useState } from 'react';

import type { ProViewportFlat } from '@modules/pro-camera';

import {
  MONITOR_LAYOUTS,
  monitorViewports,
  nextLayout,
  type MonitorLayout,
  type ProCameraInfo,
  type Size,
  type Viewport,
} from '@/core';

import { useCaptureStore } from '../captureStore';

const VERTICAL: Size = { width: 9, height: 16 };
const HORIZONTAL: Size = { width: 16, height: 9 };

export interface MonitorState {
  layout: MonitorLayout;
  cycleLayout: () => void;
  /** Null when the layout has no second framing to swap with. */
  swap: (() => void) | null;
  viewports: Viewport[];
  flat: ProViewportFlat[];
  primaryLabel: string;
  secondaryLabel: string;
  onPreviewSize: (width: number, height: number) => void;
  /** Pixel edges of the free area between the top HUD and the bottom controls. */
  setFreeTop: (px: number) => void;
  setFreeBottom: (px: number) => void;
}

const label = (s: Size) => `${s.width}:${s.height}`;

/** Which framings the Pro preview shows and where, from the saved layout choice. */
export function useMonitor(view: Size, lens: ProCameraInfo, deviceDegrees: number): MonitorState {
  const saved = useCaptureStore((s) => s.monitorLayout);
  const swapped = useCaptureStore((s) => s.monitorSwapped);
  const setPrefs = useCaptureStore((s) => s.set);
  const layout = MONITOR_LAYOUTS.includes(saved) ? saved : 'single';
  const [preview, setPreview] = useState<Size | null>(null);
  const [freeTop, setFreeTop] = useState(0);
  const [freeBottom, setFreeBottom] = useState(0);

  const primary = swapped ? HORIZONTAL : VERTICAL;
  const secondary = swapped ? VERTICAL : HORIZONTAL;

  const viewports = useMemo(() => {
    if (!preview || view.height <= 0) return [];
    // The camera buffer is in sensor orientation; the preview shows it upright.
    const natural =
      lens.sensorOrientation % 180 === 90
        ? { width: preview.height, height: preview.width }
        : preview;
    const top = Math.min(0.5, freeTop / view.height);
    const bottom = freeBottom > freeTop ? Math.min(1, freeBottom / view.height) : 1;
    return monitorViewports({
      view,
      natural,
      deviceDegrees,
      layout,
      primary,
      secondary,
      area: { top, bottom },
    });
  }, [
    preview,
    view,
    lens.sensorOrientation,
    freeTop,
    freeBottom,
    deviceDegrees,
    layout,
    primary,
    secondary,
  ]);

  const flat = useMemo(
    () =>
      viewports.map((v) => ({
        sx: v.source.x,
        sy: v.source.y,
        sw: v.source.width,
        sh: v.source.height,
        dx: v.dest.x,
        dy: v.dest.y,
        dw: v.dest.width,
        dh: v.dest.height,
      })),
    [viewports],
  );

  return {
    layout,
    cycleLayout: () => setPrefs({ monitorLayout: nextLayout(layout) }),
    swap:
      layout === 'pip' || layout === 'split' ? () => setPrefs({ monitorSwapped: !swapped }) : null,
    viewports,
    flat,
    primaryLabel: label(primary),
    secondaryLabel: label(secondary),
    onPreviewSize: (width, height) => setPreview({ width, height }),
    setFreeTop,
    setFreeBottom,
  };
}
