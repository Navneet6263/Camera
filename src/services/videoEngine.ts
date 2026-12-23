/**
 * Safe access to the native video engine. Returns null instead of crashing
 * when the module is missing (for example in Expo Go or a stale dev build).
 */
import type { VideoEngine as VideoEngineInstance } from '@modules/video-engine';

/** The native module: typed calls plus typed addListener for engine events. */
export type VideoEngineHandle = typeof VideoEngineInstance;

let cached: VideoEngineHandle | null | undefined;

export function getVideoEngine(): VideoEngineHandle | null {
  if (cached === undefined) {
    try {
      // Loaded lazily so a missing native module is caught here, not at import time.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('@modules/video-engine') as typeof import('@modules/video-engine');
      cached = mod.VideoEngine;
    } catch {
      cached = null;
    }
  }
  return cached;
}
