import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/ui/Button';
import { colors, spacing } from '@/ui/theme';

interface Props {
  canAsk: boolean;
  onAsk: () => void;
}

/** Shown instead of the camera until access is granted. Never crashes on denial. */
export function PermissionGate({ canAsk, onAsk }: Props) {
  const { t } = useTranslation();
  return (
    <View style={styles.wrap}>
      <Text style={styles.title} accessibilityRole="header">
        {t('capture.permTitle')}
      </Text>
      <Text style={styles.body}>{canAsk ? t('capture.permBody') : t('capture.permDenied')}</Text>
      {canAsk ? (
        <Button label={t('capture.permAllow')} onPress={onAsk} />
      ) : (
        <Button label={t('capture.permSettings')} onPress={() => void Linking.openSettings()} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
  body: { color: colors.textMuted, fontSize: 16 },
});
