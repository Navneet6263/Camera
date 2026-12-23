import { create } from 'zustand';

import type { DynamicRangeId, MonitorLayout, ResolutionId, TimerSeconds } from '@/core';
import { readSetting, writeSetting } from '@/db/settingsRepo';

export type CaptureMode = 'single' | 'dual' | 'pro';

export interface CapturePrefs {
  mode: CaptureMode;
  resolution: ResolutionId;
  fps: number;
  dynamicRange: DynamicRangeId;
  stabilization: boolean;
  torch: boolean;
  exposureBias: number;
  timer: TimerSeconds;
  safeZones: boolean;
  grid: boolean;
  level: boolean;
  teleprompter: boolean;
  script: string;
  /** Teleprompter speed in pixels per second. */
  scrollSpeed: number;
  zebra: boolean;
  /** Zebra level in IRE; checked against ZEBRA_LEVELS_IRE where it is used. */
  zebraIre: number;
  peaking: boolean;
  histogram: boolean;
  /** Pro mode multi-view: single, PiP, split or angle tiles. */
  monitorLayout: MonitorLayout;
  /** PiP / split show 16:9 big and 9:16 small when true. */
  monitorSwapped: boolean;
}

export const DEFAULT_PREFS: CapturePrefs = {
  mode: 'single',
  resolution: '4k',
  fps: 30,
  dynamicRange: 'sdr',
  stabilization: true,
  torch: false,
  exposureBias: 0,
  timer: 0,
  safeZones: true,
  grid: false,
  level: true,
  teleprompter: false,
  script: '',
  scrollSpeed: 35,
  zebra: false,
  zebraIre: 100,
  peaking: false,
  histogram: false,
  monitorLayout: 'pip',
  monitorSwapped: false,
};

const KEY = 'capturePrefs';

interface CaptureState extends CapturePrefs {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (patch: Partial<CapturePrefs>) => void;
}

/** Keeps only known keys with the right type, so old or broken JSON cannot crash the camera. */
export function parsePrefs(json: string | null): CapturePrefs {
  if (!json) return DEFAULT_PREFS;
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    const result: Record<string, unknown> = { ...DEFAULT_PREFS };
    for (const [key, fallback] of Object.entries(DEFAULT_PREFS)) {
      if (typeof raw[key] === typeof fallback) result[key] = raw[key];
    }
    return result as unknown as CapturePrefs;
  } catch {
    return DEFAULT_PREFS;
  }
}

function pickPrefs(state: CapturePrefs): CapturePrefs {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_PREFS)) out[key] = state[key as keyof CapturePrefs];
  return out as unknown as CapturePrefs;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useCaptureStore = create<CaptureState>()((set, get) => ({
  ...DEFAULT_PREFS,
  hydrated: false,
  hydrate: async () => {
    const prefs = parsePrefs(await readSetting(KEY));
    set({ ...prefs, hydrated: true });
  },
  set: (patch) => {
    set(patch);
    if (saveTimer) clearTimeout(saveTimer);
    // Debounced so typing a script does not write the database on every key.
    saveTimer = setTimeout(() => {
      writeSetting(KEY, JSON.stringify(pickPrefs(get()))).catch((e: unknown) =>
        console.warn('Capture settings not saved', e),
      );
    }, 400);
  },
}));
