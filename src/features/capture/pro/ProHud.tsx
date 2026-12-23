import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  formatFocusDistance,
  formatTimecode,
  shutterAngle,
  type ProCameraInfo,
  type ProSettings,
  type ProStats,
  type ResolutionId,
} from '@/core';
import { colors, MIN_TOUCH, spacing } from '@/ui/theme';

export type ProParam = 'format' | 'shutter' | 'iso' | 'wb' | 'focus' | 'ev';

interface Props {
  lens: ProCameraInfo;
  resolution: ResolutionId;
  fps: number;
  codec: string;
  settings: ProSettings;
  stats: ProStats | null;
  recording: boolean;
  /** Date.now() when recording began; null while idle. */
  startedAt: number | null;
  open: ProParam | null;
  onOpen: (param: ProParam | null) => void;
}

const RES_LABEL: Readonly<Record<ResolutionId, string>> = {
  '8k': '8K',
  '4k': '4K',
  '1080p': '1080',
  '720p': '720',
};

/** Owns its own ticker so only the timecode re-renders every frame. */
function Timecode({ startedAt, fps }: { startedAt: number | null; fps: number }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => setNow(Date.now()), Math.max(40, 1000 / Math.max(1, fps)));
    return () => clearInterval(id);
  }, [startedAt, fps]);
  const text = formatTimecode(startedAt === null ? 0 : now - startedAt, fps);
  return (
    <Text
      style={[styles.timecode, startedAt !== null && styles.timecodeRec]}
      accessibilityLabel={t('pro.a11y.timecode', { time: text })}
    >
      {text}
    </Text>
  );
}

const angleText = (a: number) => `${Number.isInteger(a) ? a : a.toFixed(1)}°`;

/** Cinema-style parameter strip: every value on screen, tap one to change it. */
export function ProHud(p: Props) {
  const { t } = useTranslation();
  const s = p.settings;
  const manualExposure = s.exposureMode === 'manual';
  const liveExposure = manualExposure ? s.exposureNs : p.stats?.exposureNs;
  const liveIso = manualExposure ? s.iso : p.stats?.iso;
  const liveFocus = s.focusMode === 'manual' ? s.focusDiopters : p.stats?.focusDiopters;
  const ev = s.aeCompensationSteps * p.lens.aeCompensation.step;
  const dash = '—';

  const tiles: { key: ProParam; label: string; value: string; auto: boolean }[] = [
    {
      key: 'format',
      label: t('pro.format'),
      value: `${RES_LABEL[p.resolution]} · ${p.fps}`,
      auto: false,
    },
    {
      key: 'shutter',
      label: t('pro.shutter'),
      value: liveExposure ? angleText(shutterAngle(liveExposure, p.fps)) : dash,
      auto: !manualExposure,
    },
    {
      key: 'iso',
      label: t('pro.iso'),
      value: liveIso ? String(Math.round(liveIso)) : dash,
      auto: !manualExposure,
    },
    {
      key: 'wb',
      label: t('pro.wb'),
      value: t(`pro.awb.${s.awbMode}`),
      auto: s.awbMode === 'auto' && !s.awbLocked,
    },
    {
      key: 'focus',
      label: t('pro.focus'),
      value:
        p.lens.minFocusDiopters > 0 && liveFocus !== undefined
          ? formatFocusDistance(liveFocus)
          : dash,
      auto: s.focusMode === 'auto',
    },
    {
      key: 'ev',
      label: t('pro.ev'),
      value: manualExposure ? dash : `${ev > 0 ? '+' : ''}${ev.toFixed(1)}`,
      auto: false,
    },
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.timeRow}>
        <View style={[styles.recBadge, p.recording && styles.recBadgeOn]}>
          <Text style={styles.recText}>{p.recording ? t('pro.rec') : t('pro.standby')}</Text>
        </View>
        <Timecode startedAt={p.startedAt} fps={p.fps} />
        <Text style={styles.codec}>{p.codec.toUpperCase()}</Text>
      </View>
      <View style={styles.tiles}>
        {tiles.map((tile) => {
          const selected = p.open === tile.key;
          const locked = (tile.key === 'wb' && s.awbLocked) || (tile.key === 'ev' && s.aeLocked);
          return (
            <Pressable
              key={tile.key}
              accessibilityRole="button"
              accessibilityLabel={t('pro.a11y.tile', {
                name: tile.label,
                value: `${tile.auto ? `${t('pro.auto')} ` : ''}${tile.value}${locked ? `, ${t('pro.locked')}` : ''}`,
              })}
              accessibilityState={{ selected, disabled: tile.key === 'format' && p.recording }}
              onPress={() => p.onOpen(selected ? null : tile.key)}
              style={[styles.tile, selected && styles.tileSelected]}
            >
              <Text style={[styles.tileLabel, selected && styles.tileLabelSelected]}>
                {tile.label}
                {tile.auto ? ` · ${t('pro.autoShort')}` : ''}
                {locked ? ' 🔒' : ''}
              </Text>
              <Text
                style={[styles.tileValue, selected && styles.tileValueSelected]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {tile.value}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: 'rgba(10,10,12,0.82)', paddingBottom: spacing.xs },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  recBadge: {
    minWidth: 52,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.textMuted,
    alignItems: 'center',
  },
  recBadgeOn: { backgroundColor: colors.danger, borderColor: colors.danger },
  recText: { color: colors.text, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  timecode: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  timecodeRec: { color: colors.danger },
  codec: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    minWidth: 52,
    textAlign: 'right',
  },
  tiles: { flexDirection: 'row', paddingHorizontal: spacing.xs },
  tile: {
    flex: 1,
    minHeight: MIN_TOUCH,
    marginHorizontal: 2,
    paddingVertical: spacing.xs,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileSelected: { backgroundColor: colors.accent },
  tileLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  tileLabelSelected: { color: '#000' },
  tileValue: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  tileValueSelected: { color: '#000' },
});
