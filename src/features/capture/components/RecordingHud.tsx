import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  formatDuration,
  LOW_STORAGE_WARNING_MS,
  remainingRecordingMs,
  thermalAdvice,
  type ResolutionId,
  type ThermalState,
} from '@/core';
import { colors, spacing } from '@/ui/theme';

interface Props {
  recording: boolean;
  elapsedMs: number;
  freeBytes: number | null;
  bitrate: number;
  thermal: ThermalState;
  resolution: ResolutionId;
  onSwitchTo1080p: () => void;
  /** Pro mode shows its own timecode. */
  hideTime?: boolean;
}

/** Recording time, storage estimate and temperature warnings. */
export function RecordingHud(p: Props) {
  const { t } = useTranslation();
  const leftMs = p.freeBytes === null ? null : remainingRecordingMs(p.freeBytes, p.bitrate);
  const advice = thermalAdvice(p.thermal, p.resolution);

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.row}>
        {p.recording && !p.hideTime && (
          <Text style={styles.rec} accessibilityLiveRegion="polite">
            ● {formatDuration(p.elapsedMs)}
          </Text>
        )}
        {leftMs !== null && (
          <Text
            style={[styles.storage, leftMs < LOW_STORAGE_WARNING_MS && styles.warn]}
            accessibilityLabel={t('capture.a11y.storageLeft', { time: formatDuration(leftMs) })}
          >
            {t('capture.storageLeft', { time: formatDuration(leftMs) })}
          </Text>
        )}
      </View>
      {advice !== 'none' && (
        <View style={styles.banner} accessibilityRole="alert">
          <Text style={styles.bannerText}>
            {advice === 'stop-soon' ? t('capture.thermalStop') : t('capture.thermalSuggest')}
          </Text>
          {advice === 'suggest-1080p' && !p.recording && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('capture.switch1080')}
              onPress={p.onSwitchTo1080p}
              style={styles.bannerButton}
            >
              <Text style={styles.bannerButtonText}>{t('capture.switch1080')}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs, alignItems: 'center' },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  rec: { color: colors.danger, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  storage: { color: colors.textMuted, fontSize: 12 },
  warn: { color: colors.accent },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(255,69,58,0.85)',
    borderRadius: 12,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  bannerText: { color: colors.text, fontSize: 13, flexShrink: 1 },
  bannerButton: {
    backgroundColor: colors.text,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  bannerButtonText: { color: '#000', fontWeight: '700', fontSize: 12 },
});
