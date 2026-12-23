import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/ui/Button';
import { colors, spacing } from '@/ui/theme';

import { useEngineDiagnostics } from './useEngineDiagnostics';

export function EngineDiagnosticsCard() {
  const { t } = useTranslation();
  const { available, thermal, encoders, error, refresh } = useEngineDiagnostics();

  return (
    <View style={styles.card} accessible={false}>
      <Text style={styles.heading} accessibilityRole="header">
        {t('settings.engine')}
      </Text>
      {!available ? (
        <Text style={styles.warning}>{t('settings.engineUnavailable')}</Text>
      ) : (
        <>
          <Text style={styles.label}>{t('settings.thermal')}</Text>
          <Text style={styles.value}>
            {thermal ? t(`thermal.${thermal}`) : t('common.loading')}
          </Text>
          <Text style={styles.label}>{t('settings.encoders')}</Text>
          {encoders === null ? (
            <Text style={styles.value}>{t('common.loading')}</Text>
          ) : encoders.codecs.length === 0 ? (
            <Text style={styles.value}>{t('settings.noEncoders')}</Text>
          ) : (
            encoders.codecs.map((c) => (
              <Text key={c.codec} style={styles.value}>
                {t('settings.encoderRow', {
                  codec: c.codec.toUpperCase(),
                  width: c.maxWidth,
                  height: c.maxHeight,
                  kind: c.hardwareAccelerated ? t('settings.hardware') : t('settings.software'),
                })}
              </Text>
            ))
          )}
          {error ? (
            <Text style={styles.warning} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <Button label={t('settings.refresh')} onPress={refresh} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.md,
    gap: spacing.sm,
  },
  heading: { color: colors.text, fontSize: 18, fontWeight: '700' },
  label: { color: colors.textMuted, fontSize: 14, marginTop: spacing.sm },
  value: { color: colors.text, fontSize: 16 },
  warning: { color: colors.danger, fontSize: 14 },
});
