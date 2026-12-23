import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Chip } from '@/ui/Chip';
import { colors, spacing } from '@/ui/theme';

import type { CaptureMode } from '../captureStore';
import type { RecordPhase } from '../hooks/useRecorder';

interface Props {
  phase: RecordPhase;
  mode: CaptureMode;
  /** Modes this phone can use, in cycle order. */
  modes: readonly CaptureMode[];
  onRecord: () => void;
  onStop: () => void;
  onCancelCountdown: () => void;
  onMode: (mode: CaptureMode) => void;
  onLibrary: () => void;
}

const MODE_LABEL = {
  single: 'capture.modeSingle',
  dual: 'capture.modeDual',
  pro: 'capture.modePro',
} as const;

function nextMode(modes: readonly CaptureMode[], mode: CaptureMode): CaptureMode {
  return modes[(modes.indexOf(mode) + 1) % modes.length] ?? 'single';
}

export function ShutterBar(p: Props) {
  const { t } = useTranslation();
  const recording = p.phase === 'recording';
  const busy = p.phase === 'saving';
  const press = () => {
    if (p.phase === 'countdown') p.onCancelCountdown();
    else if (recording) p.onStop();
    else if (!busy) p.onRecord();
  };
  const label =
    p.phase === 'countdown'
      ? t('capture.a11y.cancelTimer')
      : recording
        ? t('capture.a11y.stop')
        : t('capture.a11y.record');

  return (
    <View style={styles.row}>
      <View style={styles.side}>
        <Chip
          label={t('nav.library')}
          accessibilityLabel={t('capture.openLibrary')}
          onPress={p.onLibrary}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy, disabled: busy }}
        onPress={press}
        style={styles.outer}
      >
        <View style={[styles.inner, recording && styles.innerRecording]} />
      </Pressable>
      <View style={styles.side}>
        {p.modes.length > 1 && !recording && !busy && (
          <Chip
            label={t(MODE_LABEL[p.mode])}
            selected={p.mode !== 'single'}
            accessibilityLabel={t('capture.a11y.mode', { mode: t(MODE_LABEL[p.mode]) })}
            accessibilityHint={t('capture.a11y.modeHint')}
            onPress={() => p.onMode(nextMode(p.modes, p.mode))}
          />
        )}
        {busy && <Text style={styles.saving}>{t('capture.saving')}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  side: { width: 96, alignItems: 'center' },
  outer: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 5,
    borderColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.danger },
  innerRecording: { width: 30, height: 30, borderRadius: 6 },
  saving: { color: colors.text, fontSize: 12 },
});
