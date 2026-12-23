import { useTranslation } from 'react-i18next';
import { StyleSheet, Switch, Text, View } from 'react-native';

import type { LanguageSetting } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';
import { Button } from '@/ui/Button';
import { colors, spacing } from '@/ui/theme';
import { Screen } from '@/ui/Screen';

import { EngineDiagnosticsCard } from './EngineDiagnosticsCard';

const LANGUAGES: { value: LanguageSetting; key: string }[] = [
  { value: 'system', key: 'settings.languageSystem' },
  { value: 'en', key: 'settings.languageEnglish' },
  { value: 'hi', key: 'settings.languageHindi' },
];

export function SettingsScreen() {
  const { t } = useTranslation();
  const { language, preferHevc, setLanguage, setPreferHevc } = useSettingsStore();

  return (
    <Screen>
      <Text style={styles.heading} accessibilityRole="header">
        {t('settings.language')}
      </Text>
      <View style={styles.row} accessibilityRole="radiogroup">
        {LANGUAGES.map((l) => (
          <View key={l.value} style={styles.flex}>
            <Button
              label={`${language === l.value ? '✓ ' : ''}${t(l.key)}`}
              onPress={() => void setLanguage(l.value)}
            />
          </View>
        ))}
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.text}>{t('settings.preferHevc')}</Text>
        <Switch
          value={preferHevc}
          onValueChange={(v) => void setPreferHevc(v)}
          accessibilityLabel={t('settings.preferHevc')}
          accessibilityHint={t('settings.preferHevcHint')}
        />
      </View>

      <EngineDiagnosticsCard />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { color: colors.text, fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  text: { color: colors.text, fontSize: 16, flexShrink: 1 },
});
