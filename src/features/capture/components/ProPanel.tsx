import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { CameraController } from 'react-native-vision-camera';

import {
  formatShutter,
  ZEBRA_LEVELS_IRE,
  isoStopsWithin,
  maxShutterForFps,
  shutterFor180Degrees,
  shutterStopsWithin,
  snapExposureBias,
} from '@/core';
import { Chip } from '@/ui/Chip';
import { Stepper } from '@/ui/Stepper';
import { colors, spacing } from '@/ui/theme';

import type { CapturePrefs } from '../captureStore';
import type { DeviceCaps } from '../deviceCaps';

type AidPrefs = Pick<CapturePrefs, 'zebra' | 'zebraIre' | 'peaking' | 'histogram'>;

interface Props {
  caps: DeviceCaps;
  controller: CameraController | undefined;
  fps: number;
  exposureBias: number;
  onExposureBias: (value: number) => void;
  /** Locks AE/AF/AWB at the centre of the frame, or releases the lock. */
  onMeteringLock: (locked: boolean) => Promise<void>;
  aids: AidPrefs;
  /** Null while recording: adding the analysis output would restart the session. */
  onAids: ((patch: Partial<AidPrefs>) => void) | null;
}

const step = <T,>(list: readonly T[], current: T, dir: 1 | -1): T => {
  const i = list.indexOf(current);
  return list[Math.min(list.length - 1, Math.max(0, (i < 0 ? 0 : i) + dir))] ?? current;
};

/** Off -> 70 -> 95 -> 100 -> off. */
function nextZebra(aids: AidPrefs): Partial<AidPrefs> {
  const levels: readonly number[] = ZEBRA_LEVELS_IRE;
  if (!aids.zebra) return { zebra: true, zebraIre: levels[0] };
  const next = levels[levels.indexOf(aids.zebraIre) + 1];
  return next === undefined ? { zebra: false } : { zebraIre: next };
}

export function ProPanel({
  caps,
  controller,
  fps,
  exposureBias,
  onExposureBias,
  onMeteringLock,
  aids,
  onAids,
}: Props) {
  const { t } = useTranslation();
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [iso, setIso] = useState<number | null>(null);
  const [shutter, setShutter] = useState<number | null>(null);

  const run = (fn: () => Promise<void>) => {
    setError(null);
    fn().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };

  const bias = caps.exposureBias;
  const manual = caps.manualExposure && controller ? controller : null;
  const isoStops = manual ? isoStopsWithin({ min: manual.minISO, max: manual.maxISO }) : [];
  // A shutter longer than one frame is impossible at this frame rate.
  const shutterStops = manual
    ? shutterStopsWithin({
        min: manual.minExposureDuration,
        max: Math.min(manual.maxExposureDuration, maxShutterForFps(fps)),
      })
    : [];

  const applyManual = (nextIso: number, nextShutter: number) => {
    if (!manual) return;
    setIso(nextIso);
    setShutter(nextShutter);
    run(() => manual.setExposureLocked(nextShutter, nextIso));
  };
  const curIso = iso ?? isoStops[0] ?? 0;
  const curShutter = shutter ?? shutterStops[0] ?? 0;

  return (
    <View style={styles.panel}>
      {bias && (
        <Stepper
          label={t('capture.ev')}
          value={`${exposureBias > 0 ? '+' : ''}${exposureBias.toFixed(1)}`}
          minusLabel={t('capture.a11y.evDown')}
          plusLabel={t('capture.a11y.evUp')}
          onMinus={() => onExposureBias(snapExposureBias(exposureBias - 1 / 3, bias))}
          onPlus={() => onExposureBias(snapExposureBias(exposureBias + 1 / 3, bias))}
        />
      )}
      {caps.meteringLock && (
        <Chip
          label={locked ? t('capture.lockOn') : t('capture.lockOff')}
          selected={locked}
          accessibilityLabel={t('capture.a11y.lock')}
          onPress={() =>
            run(async () => {
              await onMeteringLock(!locked);
              setLocked(!locked);
            })
          }
        />
      )}
      {manual && isoStops.length > 0 && shutterStops.length > 0 ? (
        <>
          <Stepper
            label="ISO"
            value={String(curIso)}
            minusLabel={t('capture.a11y.isoDown')}
            plusLabel={t('capture.a11y.isoUp')}
            onMinus={() => applyManual(step(isoStops, curIso, -1), curShutter)}
            onPlus={() => applyManual(step(isoStops, curIso, 1), curShutter)}
          />
          <Stepper
            label={t('capture.shutter')}
            value={formatShutter(curShutter)}
            minusLabel={t('capture.a11y.shutterLonger')}
            plusLabel={t('capture.a11y.shutterShorter')}
            onMinus={() => applyManual(curIso, step(shutterStops, curShutter, -1))}
            onPlus={() => applyManual(curIso, step(shutterStops, curShutter, 1))}
          />
          <View style={styles.row}>
            <Chip
              label={t('capture.rule180')}
              accessibilityLabel={t('capture.a11y.rule180')}
              onPress={() =>
                applyManual(
                  curIso,
                  shutterFor180Degrees(fps, {
                    min: manual.minExposureDuration,
                    max: manual.maxExposureDuration,
                  }),
                )
              }
            />
            <Chip
              label={t('capture.auto')}
              accessibilityLabel={t('capture.a11y.auto')}
              onPress={() =>
                run(async () => {
                  await manual.resetFocus();
                  setIso(null);
                  setShutter(null);
                })
              }
            />
          </View>
        </>
      ) : (
        <Text style={styles.note}>{t('capture.manualUnavailable')}</Text>
      )}
      {onAids && (
        <View style={styles.row}>
          <Chip
            label={aids.zebra ? `${t('capture.zebra')} ${aids.zebraIre}%` : t('capture.zebra')}
            selected={aids.zebra}
            accessibilityLabel={t('capture.a11y.zebra')}
            onPress={() => onAids(nextZebra(aids))}
          />
          <Chip
            label={t('capture.peaking')}
            selected={aids.peaking}
            accessibilityLabel={t('capture.a11y.peaking')}
            onPress={() => onAids({ peaking: !aids.peaking })}
          />
          <Chip
            label={t('capture.histogram')}
            selected={aids.histogram}
            accessibilityLabel={t('capture.a11y.histogram')}
            onPress={() => onAids({ histogram: !aids.histogram })}
          />
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginHorizontal: spacing.md,
    padding: spacing.sm,
    gap: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 14,
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  note: { color: colors.textMuted, fontSize: 12 },
  error: { color: colors.danger, fontSize: 12 },
});
