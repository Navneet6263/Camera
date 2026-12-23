import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { activeLens, zoomPresets, type LensDeviceInfo } from '@/core';
import { Chip } from '@/ui/Chip';
import { spacing } from '@/ui/theme';

interface Props {
  lens: LensDeviceInfo;
  zoom: number;
  onZoom: (zoom: number) => void;
}

/** 0.5× / 1× / 2× / 4× (only what the phone reaches). Pinch is handled by the preview. */
export function ZoomBar({ lens, zoom, onZoom }: Props) {
  const { t } = useTranslation();
  const presets = zoomPresets(lens);
  if (presets.length < 2) return null;
  // Highlight the preset nearest to the live zoom.
  const nearest = presets.reduce((a, b) =>
    Math.abs(b.zoom - zoom) < Math.abs(a.zoom - zoom) ? b : a,
  );
  const lensName = t(`capture.lens.${activeLens(lens, zoom)}`);

  return (
    <View style={styles.row} accessibilityLabel={t('capture.a11y.lensNow', { lens: lensName })}>
      {presets.map((p) => (
        <Chip
          key={p.zoom}
          label={`${p.display}×`}
          selected={p === nearest}
          accessibilityLabel={t('capture.a11y.zoom', { value: p.display })}
          onPress={() => onZoom(p.zoom)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
});
