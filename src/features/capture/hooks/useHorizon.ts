import { Accelerometer } from 'expo-sensors';
import { useEffect, useState } from 'react';

import { rollDegrees, smoothValue } from '@/core';

/** Roll angle in degrees for the level indicator; null when no sensor. */
export function useHorizon(enabled: boolean): number | null {
  const [roll, setRoll] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let smoothed = 0;
    let sub: { remove: () => void } | null = null;
    Accelerometer.isAvailableAsync()
      .then((available) => {
        if (!active || !available) return;
        Accelerometer.setUpdateInterval(100);
        sub = Accelerometer.addListener(({ x, y }) => {
          smoothed = smoothValue(smoothed, rollDegrees(x, y), 0.3);
          setRoll(smoothed);
        });
      })
      .catch(() => setRoll(null));
    return () => {
      active = false;
      sub?.remove();
    };
  }, [enabled]);

  return enabled ? roll : null;
}
