import { useFocusEffect } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getPreset } from '@/core';
import type { QueuedExport } from '@/db/exportRow';
import { Button } from '@/ui/Button';
import { colors, spacing } from '@/ui/theme';

import {
  cancelExport,
  loadExports,
  removeExport,
  retryExport,
  startQueue,
  useExportStore,
} from './exportQueue';

function useRun() {
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) => {
    setError(null);
    fn().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  return { error, run };
}

function JobRow({ job, run }: { job: QueuedExport; run: (fn: () => Promise<void>) => void }) {
  const { t } = useTranslation();
  const name = t(getPreset(job.spec.presetId).labelKey);
  const part =
    job.partCount > 1 ? ` · ${t('export.part', { part: job.part, count: job.partCount })}` : '';
  const percent = Math.round(job.progress * 100);
  const status =
    job.status === 'failed' && job.errorCode
      ? t(`errors.${job.errorCode}`, { defaultValue: t('export.failed') })
      : t(`export.status.${job.status}`, { percent });
  const outputUri = job.outputUri;

  return (
    <View style={styles.row} accessible={false}>
      <Text style={styles.title} accessibilityLabel={`${name}${part}, ${status}`}>
        {name}
        {part}
      </Text>
      <Text style={[styles.meta, job.status === 'failed' && styles.error]}>{status}</Text>
      {job.status === 'running' && (
        <View
          style={styles.track}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: percent }}
        >
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
      )}
      <View style={styles.actions}>
        {(job.status === 'running' || job.status === 'queued') && (
          <Button label={t('common.cancel')} onPress={() => run(() => cancelExport(job.id))} />
        )}
        {(job.status === 'failed' || job.status === 'cancelled') && (
          <Button label={t('export.retry')} onPress={() => run(() => retryExport(job.id))} />
        )}
        {job.status === 'completed' && outputUri && (
          <Button
            label={t('export.share')}
            hint={t('export.shareHint')}
            onPress={() =>
              run(async () => {
                if (!(await Sharing.isAvailableAsync()))
                  throw new Error(t('export.shareUnavailable'));
                await Sharing.shareAsync(outputUri, { mimeType: 'video/mp4' });
              })
            }
          />
        )}
        {job.status !== 'running' && job.status !== 'queued' && (
          <Button
            label={t('export.remove')}
            hint={t('export.removeHint')}
            onPress={() => run(() => removeExport(job.id))}
          />
        )}
      </View>
    </View>
  );
}

/** The export queue: progress, cancel, retry, share. */
export function ExportsScreen() {
  const { t } = useTranslation();
  const jobs = useExportStore((s) => s.jobs);
  const loaded = useExportStore((s) => s.loaded);
  const paused = useExportStore((s) => s.paused);
  const running = useExportStore((s) => s.running);
  const { error, run } = useRun();

  useFocusEffect(
    useCallback(() => {
      loadExports().catch((e: unknown) => console.warn('Exports not loaded', e));
    }, []),
  );

  const hasQueued = jobs.some((j) => j.status === 'queued');

  return (
    <SafeAreaView style={styles.root} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={jobs}
        keyExtractor={(j) => j.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            {paused && (
              <Text style={styles.paused} accessibilityLiveRegion="polite">
                {t(`export.paused.${paused}`)}
              </Text>
            )}
            {!running && hasQueued && (
              <Button label={t('export.resume')} onPress={() => startQueue()} />
            )}
            {error && <Text style={styles.error}>{error}</Text>}
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>{loaded ? t('export.empty') : t('common.loading')}</Text>
        }
        renderItem={({ item }) => <JobRow job={item} run={run} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.md, gap: spacing.sm },
  header: { gap: spacing.sm },
  empty: { color: colors.textMuted, fontSize: 16, textAlign: 'center', marginTop: 48 },
  row: { backgroundColor: colors.surface, borderRadius: 12, padding: spacing.md, gap: spacing.xs },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.textMuted, fontSize: 14 },
  error: { color: colors.danger, fontSize: 14 },
  paused: { color: colors.accent, fontSize: 14 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: colors.accent },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
});
