import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, PanResponder, StyleSheet, Text, View } from 'react-native';

import {
  cropRectAt,
  getPreset,
  rectCenter,
  type FrameImage,
  type Point,
  type PresetId,
} from '@/core';
import { colors, spacing } from '@/ui/theme';

interface Props {
  presetId: PresetId;
  frame: FrameImage;
  center: Point;
  onChange: (center: Point) => void;
}

/** Card width; the frame is scaled to fit. */
const CARD_WIDTH = 150;

/**
 * Shows the preview frame with this platform's crop. Dragging moves the crop;
 * the crop size is fixed by the platform's aspect (the largest that fits).
 */
export function CropCard({ presetId, frame, center, onChange }: Props) {
  const { t } = useTranslation();
  const preset = getPreset(presetId);
  const size = { width: CARD_WIDTH, height: (CARD_WIDTH * frame.height) / frame.width };
  const rect = cropRectAt(frame, preset.aspect, center);
  // Latest values for the responder, which is created once.
  const latest = useRef({ rect, size, onChange });
  useEffect(() => {
    latest.current = { rect, size, onChange };
  });
  const dragStart = useRef<Point | null>(null);

  // The handlers read refs only while a finger moves, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragStart.current = rectCenter(latest.current.rect);
      },
      onPanResponderMove: (_, g) => {
        const { size: s, onChange: change } = latest.current;
        const start = dragStart.current;
        if (!start) return;
        change({
          x: Math.min(1, Math.max(0, start.x + g.dx / s.width)),
          y: Math.min(1, Math.max(0, start.y + g.dy / s.height)),
        });
      },
      onPanResponderRelease: () => {
        dragStart.current = null;
      },
    }),
  );

  const label = t(preset.labelKey);
  const step = 0.05;
  const nudge = (dx: number, dy: number) =>
    onChange({
      x: Math.min(1, Math.max(0, center.x + dx)),
      y: Math.min(1, Math.max(0, center.y + dy)),
    });

  return (
    <View style={styles.card}>
      <View
        style={[styles.frame, size]}
        {...responder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('editor.a11y.crop', { platform: label })}
        accessibilityHint={t('editor.a11y.cropHint')}
        accessibilityActions={[
          { name: 'increment', label: t('editor.a11y.moveRight') },
          { name: 'decrement', label: t('editor.a11y.moveLeft') },
        ]}
        onAccessibilityAction={(e) => {
          // The crop moves along the axis where it is smaller than the frame.
          const d = e.nativeEvent.actionName === 'increment' ? step : -step;
          if (rect.width < 1) nudge(d, 0);
          else nudge(0, d);
        }}
      >
        <Image source={{ uri: frame.uri }} style={size} resizeMode="cover" />
        <View
          pointerEvents="none"
          style={[
            styles.crop,
            {
              left: rect.x * size.width,
              top: rect.y * size.height,
              width: rect.width * size.width,
              height: rect.height * size.height,
            },
          ]}
        />
      </View>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs, alignItems: 'center' },
  frame: { overflow: 'hidden', borderRadius: 8, backgroundColor: colors.surface },
  crop: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: colors.accent,
    backgroundColor: 'rgba(255,214,10,0.08)',
  },
  label: { color: colors.text, fontSize: 12, fontWeight: '600' },
});
