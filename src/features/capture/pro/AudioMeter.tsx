import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/ui/theme';

/** Lowest level the bar shows, in dBFS. */
const FLOOR_DB = -60;
/** From here the bar turns yellow, then red: close to clipping. */
const WARN_DB = -12;
const CLIP_DB = -3;

const toDb = (peak: number) => (peak > 0 ? 20 * Math.log10(Math.min(1, peak)) : -Infinity);

/** Peak meter in dBFS; `peak` is 0..1 of full scale, negative when unknown. */
export function AudioMeter({ peak, enabled }: { peak: number; enabled: boolean }) {
  const { t } = useTranslation();
  const db = toDb(peak);
  const fill = enabled && peak >= 0 ? Math.max(0, Math.min(1, 1 - db / FLOOR_DB)) : 0;
  const color = db >= CLIP_DB ? colors.danger : db >= WARN_DB ? colors.accent : '#30D158';
  const label = !enabled
    ? t('pro.noAudio')
    : peak < 0
      ? t('pro.audioIdle')
      : Number.isFinite(db)
        ? `${Math.round(db)} dB`
        : '−∞ dB';

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('pro.a11y.audio', { level: label })}
    >
      <Text style={styles.label}>{t('pro.audio')}</Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${fill * 100}%`, backgroundColor: color }]} />
        <View style={[styles.tick, { left: `${(1 - WARN_DB / FLOOR_DB) * 100}%` }]} />
        <View style={[styles.tick, { left: `${(1 - CLIP_DB / FLOOR_DB) * 100}%` }]} />
      </View>
      <Text style={styles.value}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  label: { color: colors.textMuted, fontSize: 10, fontWeight: '700' },
  track: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  tick: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  value: {
    color: colors.text,
    fontSize: 10,
    minWidth: 44,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
