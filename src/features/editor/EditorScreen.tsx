import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  CENTER,
  formatDuration,
  getPreset,
  outputDurationMs,
  PRESETS,
  SPEED_OPTIONS,
} from '@/core';
import { enqueue } from '@/features/export/exportQueue';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { colors, spacing } from '@/ui/theme';

import { CropCard } from './components/CropCard';
import { TrimBar } from './components/TrimBar';
import { useEditor } from './useEditor';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Toggle(p: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggle}>
      <View style={styles.toggleText}>
        <Text style={styles.toggleLabel}>{p.label}</Text>
        <Text style={styles.toggleHint}>{p.hint}</Text>
      </View>
      <Switch
        value={p.value}
        onValueChange={p.onChange}
        accessibilityLabel={p.label}
        accessibilityHint={p.hint}
        trackColor={{ true: colors.accent, false: colors.border }}
      />
    </View>
  );
}

/** One recording in, every platform out: pick platforms, frame, trim, smart edits. */
export function EditorScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const ed = useEditor(id ?? '');
  const [queueError, setQueueError] = useState<string | null>(null);
  const [queueing, setQueueing] = useState(false);

  if (ed.project.kind !== 'ready') {
    return (
      <View style={styles.center}>
        {ed.project.kind === 'loading' ? (
          <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
        ) : (
          <Text style={styles.error}>{t('editor.notFound')}</Text>
        )}
      </View>
    );
  }
  const project = ed.project.value;
  const plan = ed.plan;
  const variants = plan?.variants ?? [];
  const frame = ed.frame.kind === 'ready' ? ed.frame.value : null;

  const exportAll = () => {
    if (!plan || variants.length === 0) return;
    setQueueing(true);
    setQueueError(null);
    enqueue(project.id, variants)
      .then(() => router.push('/exports'))
      .catch((e: unknown) => setQueueError(e instanceof Error ? e.message : String(e)))
      .finally(() => setQueueing(false));
  };

  const audioNote = !project.hasAudio
    ? t('editor.noAudio')
    : ed.envelope?.kind === 'loading'
      ? t('editor.analysingAudio')
      : ed.envelope?.kind === 'error'
        ? t('editor.audioFailed')
        : null;

  return (
    <SafeAreaView style={styles.root} edges={['bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Section title={t('editor.platforms')}>
          <View style={styles.wrap}>
            {PRESETS.map((p) => (
              <Chip
                key={p.id}
                label={t(p.labelKey)}
                selected={ed.presetIds.includes(p.id)}
                accessibilityLabel={t(p.labelKey)}
                onPress={() => ed.togglePreset(p.id)}
              />
            ))}
          </View>
        </Section>

        <Section title={t('editor.framing')}>
          {frame ? (
            <ScrollView horizontal contentContainerStyle={styles.cards}>
              {ed.presetIds.map((pid) => (
                <CropCard
                  key={pid}
                  presetId={pid}
                  frame={frame}
                  center={ed.cropCenters[pid] ?? CENTER}
                  onChange={(c) => ed.setCropCenter(pid, c)}
                />
              ))}
            </ScrollView>
          ) : (
            <Text style={styles.muted}>
              {ed.frame.kind === 'loading' ? t('common.loading') : t('editor.frameFailed')}
            </Text>
          )}
          <Text style={styles.muted}>{t('editor.framingHint')}</Text>
        </Section>

        <Section title={t('editor.trim')}>
          <TrimBar durationMs={project.durationMs} trim={ed.trim} onChange={ed.setTrim} />
        </Section>

        <Section title={t('editor.speed')}>
          <View style={styles.wrap}>
            {SPEED_OPTIONS.map((s) => (
              <Chip
                key={s}
                label={`${s}×`}
                selected={ed.speed === s}
                accessibilityLabel={t('editor.a11y.speed', { speed: s })}
                onPress={() => ed.setSpeed(s)}
              />
            ))}
          </View>
          <Text style={styles.muted}>
            {t('editor.outputLength', {
              length: formatDuration(outputDurationMs(ed.trim, ed.speed)),
            })}
          </Text>
        </Section>

        <Section title={t('editor.smart')}>
          <Toggle
            label={t('editor.autoTrim')}
            hint={ed.trimIsAuto ? t('editor.autoTrimApplied') : t('editor.autoTrimHint')}
            value={ed.autoTrim}
            onChange={ed.setAutoTrim}
          />
          <Toggle
            label={t('editor.multicam')}
            hint={t('editor.multicamHint')}
            value={ed.multicam}
            onChange={ed.setMulticam}
          />
          <Toggle
            label={t('editor.silences')}
            hint={t('editor.silencesHint')}
            value={ed.removeSilences}
            onChange={ed.setRemoveSilences}
          />
          <Toggle
            label={t('editor.split')}
            hint={t('editor.splitHint')}
            value={ed.splitLongClips}
            onChange={ed.setSplitLongClips}
          />
          {audioNote && (ed.autoTrim || ed.multicam || ed.removeSilences) && (
            <Text style={styles.muted} accessibilityLiveRegion="polite">
              {audioNote}
            </Text>
          )}
        </Section>

        <Section title={t('editor.summary')}>
          <Text style={styles.body}>{t('editor.videoCount', { count: variants.length })}</Text>
          {plan?.skipped.map((s) => (
            <Text key={s.presetId} style={styles.error}>
              {t(getPreset(s.presetId).labelKey)}: {t(`errors.${s.reason}`)}
            </Text>
          ))}
          {queueError && <Text style={styles.error}>{queueError}</Text>}
          <Button
            label={
              queueing ? t('common.loading') : t('editor.exportAll', { count: variants.length })
            }
            hint={t('editor.exportAllHint')}
            disabled={queueing || variants.length === 0 || ed.envelope?.kind === 'loading'}
            onPress={exportAll}
          />
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.lg },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  section: { gap: spacing.sm },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cards: { gap: spacing.md },
  muted: { color: colors.textMuted, fontSize: 13 },
  body: { color: colors.text, fontSize: 15 },
  error: { color: colors.danger, fontSize: 13 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  toggleText: { flex: 1, gap: 2 },
  toggleLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  toggleHint: { color: colors.textMuted, fontSize: 12 },
});
