import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Size, Viewport } from '@/core';
import { colors } from '@/ui/theme';

interface Props {
  viewports: readonly Viewport[];
  view: Size;
  /** Labels of the two framings, e.g. "9:16" and "16:9". */
  primaryLabel: string;
  secondaryLabel: string;
  /** Tapping a small framing makes it the big one. */
  onSwap: (() => void) | null;
}

/** Borders and labels over the GPU-drawn framings; the picture itself is native. */
export function MonitorOverlay(p: Props) {
  const { t } = useTranslation();
  const label = (id: Viewport['id']) => {
    switch (id) {
      case 'primary':
        return p.primaryLabel;
      case 'secondary':
        return p.secondaryLabel;
      case 'main':
        return '';
      default:
        return t(`pro.shot.${id}`);
    }
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {p.viewports
        .filter((v) => v.id !== 'main')
        .map((v) => {
          const style = {
            left: v.dest.x * p.view.width,
            top: v.dest.y * p.view.height,
            width: v.dest.width * p.view.width,
            height: v.dest.height * p.view.height,
          };
          const text = label(v.id);
          const swappable = v.id === 'secondary' && p.onSwap !== null;
          return (
            <Pressable
              key={v.id}
              style={[styles.frame, style, v.id === 'primary' && styles.primary]}
              disabled={!swappable}
              onPress={p.onSwap ?? undefined}
              accessibilityRole={swappable ? 'button' : 'image'}
              accessibilityLabel={
                swappable
                  ? t('pro.a11y.swapFraming', { framing: text })
                  : t('pro.a11y.framing', { framing: text })
              }
            >
              <Text style={styles.label}>{text}</Text>
            </Pressable>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.85)',
    borderRadius: 6,
  },
  primary: { borderColor: 'rgba(255,214,10,0.6)', borderRadius: 0 },
  label: {
    position: 'absolute',
    left: 4,
    top: 4,
    color: colors.text,
    fontSize: 11,
    fontWeight: '800',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
