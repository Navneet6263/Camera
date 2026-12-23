import { Accelerometer } from 'expo-sensors';
import { useEffect, useState } from 'react';

import { deviceRotation } from '@/core';

/**
 * How far the phone is turned clockwise from portrait (0, 90, 180, 270), from
 * gravity. The app UI stays portrait, so this is the only way to know how the
 * user holds the phone. Stays 0 when there is no sensor.
 */
export function useDeviceRotation(enabled: boolean): number {
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let sub: { remove: () => void } | null = null;
    Accelerometer.isAvailableAsync()
      .then((available) => {
        if (!active || !available) return;
        Accelerometer.setUpdateInterval(200);
        sub = Accelerometer.addListener(({ x, y }) => {
          setRotation((prev) => deviceRotation(x, y, prev));
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
      sub?.remove();
    };
  }, [enabled]);

  return rotation;
}
