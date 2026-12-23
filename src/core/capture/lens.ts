/**
 * Lens and zoom math. "Display zoom" is what the user sees (0.5×, 1×, 2×),
 * relative to the main wide lens. "Device zoom" is the factor the camera API
 * takes, which on some phones starts at the ultra-wide lens (1.0 = ultra-wide).
 */

export type PhysicalLens = 'ultra-wide-angle' | 'wide-angle' | 'telephoto';

/** The device facts we need; mapped from VisionCamera's CameraDevice. */
export interface LensDeviceInfo {
  minZoom: number;
  maxZoom: number;
  /** Device zoom factors where the camera switches to the next physical lens. */
  zoomLensSwitchFactors: readonly number[];
  physicalLenses: readonly string[];
}

export interface ZoomPreset {
  /** Display factor shown on the button, e.g. 0.5 or 2. */
  display: number;
  /** Device zoom to apply. */
  zoom: number;
}

export const DEFAULT_ZOOM_PRESETS = [0.5, 1, 2, 4] as const;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Device zoom that equals 1× on the main lens. */
export function neutralZoom(device: LensDeviceInfo): number {
  if (device.minZoom < 1) {
    // Android zoom-ratio style: 1.0 is the main lens, ultra-wide is below 1.
    return 1;
  }
  const hasUltraWide = device.physicalLenses.includes('ultra-wide-angle');
  const firstSwitch = device.zoomLensSwitchFactors[0];
  return hasUltraWide && firstSwitch !== undefined && firstSwitch > 0 ? firstSwitch : 1;
}

export function toDisplayZoom(device: LensDeviceInfo, zoom: number): number {
  return zoom / neutralZoom(device);
}

export function toDeviceZoom(device: LensDeviceInfo, display: number): number {
  return clamp(display * neutralZoom(device), device.minZoom, device.maxZoom);
}

/** Rounds a display factor for a button label: 0.6, 1, 2, 4.5 … */
export function roundDisplay(display: number): number {
  return display < 10 ? Math.round(display * 10) / 10 : Math.round(display);
}

/**
 * Zoom presets the device can really reach. The widest preset becomes the
 * true minimum (some ultra-wides are 0.6×, not 0.5×).
 */
export function zoomPresets(
  device: LensDeviceInfo,
  wanted: readonly number[] = DEFAULT_ZOOM_PRESETS,
): ZoomPreset[] {
  const minDisplay = toDisplayZoom(device, device.minZoom);
  const maxDisplay = toDisplayZoom(device, device.maxZoom);
  const presets: ZoomPreset[] = [];
  for (const display of wanted) {
    if (display < 1) {
      if (minDisplay < 1) {
        presets.push({ display: roundDisplay(minDisplay), zoom: device.minZoom });
      }
    } else if (display <= maxDisplay + 1e-6) {
      presets.push({ display, zoom: toDeviceZoom(device, display) });
    }
  }
  // Remove duplicates (e.g. two presets clamped to the same zoom).
  return presets.filter((p, i) => presets.findIndex((q) => q.zoom === p.zoom) === i);
}

/** Pinch: scale the zoom at gesture start, kept inside the device range. */
export function pinchZoom(device: LensDeviceInfo, startZoom: number, scale: number): number {
  return clamp(startZoom * scale, device.minZoom, device.maxZoom);
}

/** Which physical lens is in use at a device zoom (for the lens label). */
export function activeLens(device: LensDeviceInfo, zoom: number): PhysicalLens {
  const lenses = (['ultra-wide-angle', 'wide-angle', 'telephoto'] as const).filter((l) =>
    device.physicalLenses.includes(l),
  );
  if (lenses.length <= 1) {
    return lenses[0] ?? 'wide-angle';
  }
  if (device.minZoom < 1) {
    // Zoom-ratio devices: below 1 is ultra-wide; tele starts at its switch factor if known.
    if (zoom < 1 && lenses.includes('ultra-wide-angle')) return 'ultra-wide-angle';
    const tele = device.zoomLensSwitchFactors.find((f) => f > 1);
    return tele !== undefined && zoom >= tele && lenses.includes('telephoto')
      ? 'telephoto'
      : 'wide-angle';
  }
  let index = 0;
  for (const factor of device.zoomLensSwitchFactors) {
    if (zoom >= factor) index++;
  }
  // lenses has at least two entries here, so the index is always valid.
  return lenses[Math.min(index, lenses.length - 1)] as PhysicalLens;
}
