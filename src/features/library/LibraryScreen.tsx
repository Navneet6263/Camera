import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatDuration } from '@/core';
import type { Project } from '@/db/projectRow';
import { listProjects } from '@/db/projectsRepo';
import { Button } from '@/ui/Button';
import { colors, spacing } from '@/ui/theme';

function resolutionLabel(p: Project): string {
  const short = Math.min(p.width, p.height);
  if (short >= 4320) return '8K';
  if (short >= 2160) return '4K';
  return `${short}p`;
}

/** Real recordings from the database, newest first. */
export function LibraryScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      listProjects()
        .then((list) => active && setProjects(list))
        .catch((e: unknown) => active && setError(e instanceof Error ? e.message : String(e)));
      return () => {
        active = false;
      };
    }, []),
  );

  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <SafeAreaView style={styles.root} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={projects ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <Button
              label={t('nav.exports')}
              hint={t('library.exportsHint')}
              onPress={() => router.push('/exports')}
            />
            <Button
              label={t('nav.settings')}
              hint={t('capture.openSettingsHint')}
              onPress={() => router.push('/settings')}
            />
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {error ?? (projects === null ? t('common.loading') : t('library.empty'))}
          </Text>
        }
        renderItem={({ item }) => {
          const summary = [
            formatDuration(item.durationMs),
            resolutionLabel(item),
            item.frameRate > 0 ? `${Math.round(item.frameRate)} fps` : null,
            item.isHdr ? 'HDR' : null,
            item.captureKind === 'dual' ? t('library.dual') : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={`${date.format(item.createdAt)}, ${summary}`}
              accessibilityHint={t('library.openHint')}
              onPress={() => router.push({ pathname: '/editor/[id]', params: { id: item.id } })}
            >
              <Text style={styles.title}>{date.format(item.createdAt)}</Text>
              <Text style={styles.meta}>{summary}</Text>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.md, gap: spacing.sm },
  header: { gap: spacing.sm, marginBottom: spacing.sm },
  pressed: { opacity: 0.7 },
  empty: { color: colors.textMuted, fontSize: 16, textAlign: 'center', marginTop: 48 },
  row: { backgroundColor: colors.surface, borderRadius: 12, padding: spacing.md, gap: 4 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  meta: { color: colors.textMuted, fontSize: 14 },
});
