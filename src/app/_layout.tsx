import '@/i18n';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/ui/theme';

export default function RootLayout() {
  const { t } = useTranslation();
  const hydrate = useSettingsStore((s) => s.hydrate);

  useEffect(() => {
    hydrate().catch((e: unknown) => {
      // Settings fall back to defaults; the app stays usable without the database.
      console.warn('Settings could not be loaded', e);
    });
  }, [hydrate]);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: t('nav.capture'), headerShown: false }} />
        <Stack.Screen name="library" options={{ title: t('nav.library') }} />
        <Stack.Screen name="settings" options={{ title: t('nav.settings') }} />
        <Stack.Screen name="editor/[id]" options={{ title: t('nav.editor') }} />
        <Stack.Screen name="exports" options={{ title: t('nav.exports') }} />
      </Stack>
    </>
  );
}
