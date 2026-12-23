import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  availableWbPresets,
  awbModeFor,
  exposureForAngle,
  focusStops,
  formatFocusDistance,
  isoStopsWithin,
  shutterAngle,
  SHUTTER_ANGLES,
  type ProCameraInfo,
  type ProSettings,
  type ProStats,
  TIMER_OPTIONS,
  type ResolutionId,
  type TimerSeconds,
} from '@/core';
import { Chip } from '@/ui/Chip';
import { Stepper } from '@/ui/Stepper';
import { spacing } from '@/ui/theme';

import type { ProParam } from './ProHud';

interface Props {
  param: ProParam;
  lens: ProCameraInfo;
  settings: ProSettings;
  stats: ProStats | null;
  resolutions: ResolutionId[];
  resolution: ResolutionId;
  frameRates: number[];
  fps: number;
  recording: boolean;
  onPatch: (patch: Partial<ProSettings>) => void;
  onFormat: (patch: { resolution?: ResolutionId; fps?: number }) => void;
  timer: TimerSeconds;
  onTimer: (timer: TimerSeconds) => void;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const RES_LABEL: Readonly<Record<ResolutionId, string>> = {
  '8k': '8K',
  '4k': '4K',
  '1080p': '1080p',
  '720p': '720p',
};

/** Choices for the parameter picked in the HUD. */
export function ProDial(p: Props) {
  const { t } = useTranslation();
  const s = p.settings;
  const manual = s.exposureMode === 'manual';

  // Going manual starts from what auto exposure is doing now, so the picture does not jump.
  const manualBase = (): Partial<ProSettings> => ({
    exposureMode: 'manual',
    iso: manual ? s.iso : clamp(p.stats?.iso ?? s.iso, p.lens.isoRange.min, p.lens.isoRange.max),
    exposureNs: manual
      ? s.exposureNs
      : clamp(
          p.stats?.exposureNs ?? s.exposureNs,
          p.lens.exposureNsRange.min,
          p.lens.exposureNsRange.max,
        ),
  });

  const chip = (
    key: string,
    label: string,
    selected: boolean,
    onPress: () => void,
    a11y = label,
  ) => (
    <Chip key={key} label={label} accessibilityLabel={a11y} selected={selected} onPress={onPress} />
  );
  const autoChip = (selected: boolean, onPress: () => void) =>
    chip('auto', t('pro.auto'), selected, onPress);

  let content: React.ReactNode = null;
  switch (p.param) {
    case 'format':
      content = p.recording ? (
        <Text style={styles.note}>{t('pro.formatLocked')}</Text>
      ) : (
        <>
          {p.resolutions.map((r) =>
            chip(r, RES_LABEL[r], r === p.resolution, () => p.onFormat({ resolution: r })),
          )}
          <View style={styles.divider} />
          {p.frameRates.map((f) =>
            chip(
              `fps${f}`,
              `${f}`,
              f === p.fps,
              () => p.onFormat({ fps: f }),
              t('pro.a11y.fps', { fps: f }),
            ),
          )}
          <View style={styles.divider} />
          {p.lens.videoStabilization &&
            chip('stab', t('pro.stab'), s.stabilization, () =>
              p.onPatch({ stabilization: !s.stabilization }),
            )}
          {p.lens.torch &&
            chip('torch', t('pro.torch'), s.torch, () => p.onPatch({ torch: !s.torch }))}
          {chip(
            'timer',
            p.timer === 0 ? t('capture.timerOff') : `${p.timer}s`,
            p.timer > 0,
            () =>
              p.onTimer(
                TIMER_OPTIONS[(TIMER_OPTIONS.indexOf(p.timer) + 1) % TIMER_OPTIONS.length] ?? 0,
              ),
            t('capture.a11y.timer', { value: p.timer }),
          )}
        </>
      );
      break;
    case 'shutter': {
      const current = manual ? shutterAngle(s.exposureNs, p.fps) : null;
      content = !p.lens.manualSensor ? (
        <Text style={styles.note}>{t('pro.noManual')}</Text>
      ) : (
        <>
          {autoChip(!manual, () => p.onPatch({ exposureMode: 'auto' }))}
          {SHUTTER_ANGLES.map((a) =>
            chip(
              `a${a}`,
              `${a}°`,
              current !== null && Math.abs(current - a) < 0.5,
              () =>
                p.onPatch({
                  ...manualBase(),
                  exposureNs: exposureForAngle(a, p.fps, p.lens.exposureNsRange),
                }),
              t('pro.a11y.angle', { angle: a }),
            ),
          )}
        </>
      );
      break;
    }
    case 'iso':
      content = !p.lens.manualSensor ? (
        <Text style={styles.note}>{t('pro.noManual')}</Text>
      ) : (
        <>
          {autoChip(!manual, () => p.onPatch({ exposureMode: 'auto' }))}
          {isoStopsWithin(p.lens.isoRange).map((iso) =>
            chip(`iso${iso}`, String(iso), manual && s.iso === iso, () =>
              p.onPatch({ ...manualBase(), iso }),
            ),
          )}
        </>
      );
      break;
    case 'wb':
      content = (
        <>
          {autoChip(s.awbMode === 'auto' && !s.awbLocked, () =>
            p.onPatch({ awbMode: 'auto', awbLocked: false }),
          )}
          {availableWbPresets(p.lens.awbModes).map((preset) => {
            const mode = awbModeFor(preset);
            return chip(preset, t(`pro.awb.${mode}`), s.awbMode === mode, () =>
              p.onPatch({ awbMode: mode, awbLocked: false }),
            );
          })}
          <View style={styles.divider} />
          {s.awbMode === 'auto' &&
            chip(
              'lock',
              t('pro.lock'),
              s.awbLocked,
              () => p.onPatch({ awbLocked: !s.awbLocked }),
              t('pro.a11y.wbLock'),
            )}
        </>
      );
      break;
    case 'focus': {
      const stops = focusStops(p.lens.minFocusDiopters);
      content =
        stops.length === 0 ? (
          <Text style={styles.note}>{t('pro.fixedFocus')}</Text>
        ) : (
          <>
            {chip('af', t('pro.af'), s.focusMode === 'auto', () =>
              p.onPatch({ focusMode: 'auto' }),
            )}
            {stops.map((d) =>
              chip(
                `f${d}`,
                formatFocusDistance(d),
                s.focusMode === 'manual' && Math.abs(s.focusDiopters - d) < 1e-6,
                () => p.onPatch({ focusMode: 'manual', focusDiopters: d }),
              ),
            )}
          </>
        );
      break;
    }
    case 'ev': {
      const comp = p.lens.aeCompensation;
      const ev = s.aeCompensationSteps * comp.step;
      content = manual ? (
        <Text style={styles.note}>{t('pro.evManual')}</Text>
      ) : (
        <>
          <Stepper
            label={t('pro.ev')}
            value={`${ev > 0 ? '+' : ''}${ev.toFixed(1)}`}
            minusLabel={t('pro.a11y.evMinus')}
            plusLabel={t('pro.a11y.evPlus')}
            onMinus={() =>
              p.onPatch({ aeCompensationSteps: Math.max(comp.min, s.aeCompensationSteps - 1) })
            }
            onPlus={() =>
              p.onPatch({ aeCompensationSteps: Math.min(comp.max, s.aeCompensationSteps + 1) })
            }
          />
          {chip(
            'aelock',
            t('pro.aeLock'),
            s.aeLocked,
            () => p.onPatch({ aeLocked: !s.aeLocked }),
            t('pro.a11y.aeLock'),
          )}
        </>
      );
      break;
    }
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.panel}
      contentContainerStyle={styles.row}
    >
      {content}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: { flexGrow: 0, backgroundColor: 'rgba(10,10,12,0.82)' },
  row: { gap: spacing.sm, padding: spacing.sm, alignItems: 'center' },
  divider: { width: 1, height: 24, backgroundColor: 'rgba(255,255,255,0.2)' },
  note: { color: 'rgba(255,255,255,0.75)', fontSize: 13, paddingHorizontal: spacing.sm },
});
