import { useEffect, useState } from 'react';

import type { ThermalState } from '@/core';

import { getVideoEngine } from './videoEngine';

/** Live device temperature state from the video engine; 'unknown' without it. */
export function useThermalState(): ThermalState {
  const engine = getVideoEngine();
  const [state, setState] = useState<ThermalState>(() => {
    try {
      return engine?.getThermalState() ?? 'unknown';
    } catch {
      return 'unknown';
    }
  });

  useEffect(() => {
    if (!engine) return;
    const sub = engine.addListener('onThermalStateChange', (e) => setState(e.state));
    return () => sub.remove();
  }, [engine]);

  return state;
}
