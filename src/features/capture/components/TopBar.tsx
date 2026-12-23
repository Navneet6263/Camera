import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { TIMER_OPTIONS, type DynamicRangeId, type ResolutionId } from '@/core';
import { Chip } from '@/ui/Chip';
import { spacing } from '@/ui/theme';

import type { CapturePrefs } from '../captureStore';
import type { DeviceCaps } from '../deviceCaps';

interface Props {
  caps: DeviceCaps;
  prefs: CapturePrefs;
  resolution: ResolutionId;
  fps: number;
  dynamicRange: DynamicRangeId;
  proOpen: boolean;
  disabled: boolean;
  onChange: (patch: Partial<CapturePrefs>) => void;
  onTogglePro: () => void;
}

function next<T>(list: readonly T[], current: T): T {
  const i = list.indexOf(current);
  return list[(i + 1) % list.length] ?? current;
}

const RES_LABEL: Record<ResolutionId, string> = {
  '8k': '8K',
  '4k': '4K',
  '1080p': '1080p',
  '720p': '720p',
};
const HDR_LABEL: Record<DynamicRangeId, string> = {
  sdr: 'SDR',
  hlg: 'HDR',
  'dolby-vision': 'DV',
  log: 'LOG',
};

/** Format and tool controls. Format chips lock while recording. */
export function TopBar(props: Props) {
  const { caps, prefs, resolution, fps, dynamicRange, disabled, onChange } = props;
  const { t } = useTranslation();
  const guard = (fn: () => void) => () => {
    if (!disabled) fn();
  };

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {caps.resolutions.length > 1 && (
          <Chip
            label={RES_LABEL[resolution]}
            accessibilityLabel={t('capture.a11y.resolution', { value: RES_LABEL[resolution] })}
            onPress={guard(() => onChange({ resolution: next(caps.resolutions, resolution) }))}
          />
        )}
        {caps.fps.length > 1 && (
          <Chip
            label={`${fps}`}
            accessibilityLabel={t('capture.a11y.fps', { value: fps })}
            onPress={guard(() => onChange({ fps: next(caps.fps, fps) }))}
          />
        )}
        {caps.dynamicRanges.length > 1 && (
          <Chip
            label={HDR_LABEL[dynamicRange]}
            selected={dynamicRange !== 'sdr'}
            accessibilityLabel={t('capture.a11y.dynamicRange', { value: HDR_LABEL[dynamicRange] })}
            onPress={guard(() =>
              onChange({ dynamicRange: next(caps.dynamicRanges, dynamicRange) }),
            )}
          />
        )}
        {caps.stabilization && (
          <Chip
            label={t('capture.stab')}
            selected={prefs.stabilization}
            accessibilityLabel={t('capture.a11y.stabilization')}
            onPress={guard(() => onChange({ stabilization: !prefs.stabilization }))}
          />
        )}
        {caps.torch && (
          <Chip
            label={t('capture.torch')}
            selected={prefs.torch}
            accessibilityLabel={t('capture.a11y.torch')}
            onPress={() => onChange({ torch: !prefs.torch })}
          />
        )}
        <Chip
          label={prefs.timer === 0 ? t('capture.timerOff') : `${prefs.timer}s`}
          selected={prefs.timer > 0}
          accessibilityLabel={t('capture.a11y.timer', { value: prefs.timer })}
          onPress={guard(() => onChange({ timer: next(TIMER_OPTIONS, prefs.timer) }))}
        />
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        <Chip
          label={t('capture.zones')}
          selected={prefs.safeZones}
          accessibilityLabel={t('capture.a11y.zones')}
          onPress={() => onChange({ safeZones: !prefs.safeZones })}
        />
        <Chip
          label={t('capture.grid')}
          selected={prefs.grid}
          accessibilityLabel={t('capture.a11y.grid')}
          onPress={() => onChange({ grid: !prefs.grid })}
        />
        <Chip
          label={t('capture.level')}
          selected={prefs.level}
          accessibilityLabel={t('capture.a11y.level')}
          onPress={() => onChange({ level: !prefs.level })}
        />
        <Chip
          label={t('capture.prompter')}
          selected={prefs.teleprompter}
          accessibilityLabel={t('capture.a11y.prompter')}
          onPress={() => onChange({ teleprompter: !prefs.teleprompter })}
        />
        <Chip
          label={t('capture.pro')}
          selected={props.proOpen}
          accessibilityLabel={t('capture.a11y.pro')}
          onPress={props.onTogglePro}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Same dark strip as the Pro HUD, so every mode reads as one camera.
  wrap: { gap: spacing.xs, backgroundColor: 'rgba(10,10,12,0.82)', paddingVertical: spacing.xs },
  row: { gap: spacing.xs, paddingHorizontal: spacing.sm },
});
