import {
  displayFrame,
  fitInBox,
  framingCrop,
  monitorViewports,
  nextLayout,
  rotateRectCw,
  toNatural,
  type MonitorInput,
} from '../capture/monitor';

const close = (a: object, b: object) => {
  for (const [k, v] of Object.entries(b))
    expect((a as Record<string, number>)[k]).toBeCloseTo(v, 6);
};
const NATURAL = { width: 2160, height: 3840 }; // 4K sensor shown upright in portrait
const base: MonitorInput = {
  view: { width: 400, height: 800 },
  natural: NATURAL,
  deviceDegrees: 0,
  layout: 'single',
  primary: { width: 9, height: 16 },
  secondary: { width: 16, height: 9 },
  area: { top: 0.15, bottom: 0.75 },
};

describe('monitor geometry', () => {
  it('turns a rect clockwise in quarter steps and back', () => {
    const r = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
    close(rotateRectCw(r, 1), { x: 0.4, y: 0.1, width: 0.4, height: 0.3 });
    close(rotateRectCw(r, 4), r);
    close(rotateRectCw(rotateRectCw(r, 1), 3), r);
    close(rotateRectCw(r, -1), rotateRectCw(r, 3));
  });

  it('swaps the display frame when the phone is sideways', () => {
    expect(displayFrame(NATURAL, 0)).toEqual(NATURAL);
    expect(displayFrame(NATURAL, 90)).toEqual({ width: 3840, height: 2160 });
  });

  it('maps a display crop back to natural coordinates', () => {
    const r = { x: 0, y: 0, width: 0.5, height: 1 };
    close(toNatural(r, 0), r);
    // Phone turned 90° clockwise: the left half of the picture is the bottom half of the preview.
    close(toNatural(r, 90), { x: 0, y: 0.5, width: 1, height: 0.5 });
  });

  it('fits content inside a box keeping its pixel aspect', () => {
    const fit = fitInBox({ width: 16, height: 9 }, { x: 0, y: 0, width: 1, height: 1 }, base.view);
    close(fit, { x: 0, width: 1, height: (400 * 9) / 16 / 800 });
    expect(fit.y).toBeCloseTo((1 - fit.height) / 2, 6);
  });

  it('crops 16:9 from a portrait frame as a centred band', () => {
    const band = framingCrop(NATURAL, 0, { width: 16, height: 9 });
    close(band, { x: 0, width: 1, height: (2160 * 9) / 16 / 3840 });
    // Held sideways the picture is already 16:9, so the whole frame is used.
    close(framingCrop(NATURAL, 90, { width: 16, height: 9 }), { x: 0, y: 0, width: 1, height: 1 });
  });
});

describe('monitorViewports', () => {
  it('shows the whole frame in single view', () => {
    const [main] = monitorViewports(base);
    expect(main?.id).toBe('main');
    close(main!.source, { x: 0, y: 0, width: 1, height: 1 });
  });

  it('puts the second framing in a window above the controls in PiP', () => {
    const ports = monitorViewports({ ...base, layout: 'pip' });
    expect(ports.map((p) => p.id)).toEqual(['primary', 'secondary']);
    const pip = ports[1]!.dest;
    expect(pip.y + pip.height).toBeLessThanOrEqual(base.area.bottom);
    expect((pip.width * 400) / (pip.height * 800)).toBeCloseTo(16 / 9, 4);
  });

  it('stacks both framings inside the free area in split view', () => {
    const [top, bottom] = monitorViewports({ ...base, layout: 'split' });
    expect(top!.dest.y).toBeGreaterThanOrEqual(base.area.top);
    expect(bottom!.dest.y).toBeGreaterThan(top!.dest.y + top!.dest.height - 1e-9);
    expect(bottom!.dest.y + bottom!.dest.height).toBeLessThanOrEqual(base.area.bottom + 1e-9);
  });

  it('adds wide, medium and close tiles for a 16:9 primary too', () => {
    const ports = monitorViewports({ ...base, layout: 'angles' });
    expect(ports.map((p) => p.id)).toEqual(['main', 'wide', 'medium', 'close']);
    const land = monitorViewports({ ...base, layout: 'angles', primary: { width: 16, height: 9 } });
    expect(land).toHaveLength(4);
    expect(land[3]!.source.width).toBeLessThan(land[1]!.source.width);
  });

  it('draws nothing before the view or the camera has a size', () => {
    expect(monitorViewports({ ...base, view: { width: 0, height: 0 } })).toEqual([]);
    expect(monitorViewports({ ...base, natural: { width: 0, height: 10 } })).toEqual([]);
  });

  it('cycles through the layouts', () => {
    expect(nextLayout('single')).toBe('pip');
    expect(nextLayout('angles')).toBe('single');
  });
});
