import { useCallback, useEffect, useState } from 'react';

import type { EncoderCapabilities, ThermalState } from '@/core';
import { getVideoEngine } from '@/services/videoEngine';

export interface EngineDiagnostics {
  available: boolean;
  thermal: ThermalState | null;
  encoders: EncoderCapabilities | null;
  error: string | null;
  refresh: () => void;
}

/** Reads real values from the device's video engine. Nothing is simulated. */
export function useEngineDiagnostics(): EngineDiagnostics {
  const engine = getVideoEngine();
  const [thermal, setThermal] = useState<ThermalState | null>(null);
  const [encoders, setEncoders] = useState<EncoderCapabilities | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Bumped by refresh() to re-run the check.
  const [checkId, setCheckId] = useState(0);

  useEffect(() => {
    if (!engine) return;
    let active = true;
    engine
      .getEncoderCapabilities()
      .then((caps) => {
        if (!active) return;
        setEncoders(caps);
        setThermal(engine.getThermalState());
        setError(null);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [engine, checkId]);

  useEffect(() => {
    if (!engine) return;
    const sub = engine.addListener('onThermalStateChange', (e) => setThermal(e.state));
    return () => sub.remove();
  }, [engine]);

  const refresh = useCallback(() => setCheckId((n) => n + 1), []);

  return { available: engine !== null, thermal, encoders, error, refresh };
}
