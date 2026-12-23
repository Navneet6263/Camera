import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PanResponder, StyleSheet, Text, View, type PanResponderInstance } from 'react-native';

import { formatDuration, MIN_TRIM_LENGTH_MS, type Trim } from '@/core';
import { colors, MIN_TOUCH, spacing } from '@/ui/theme';

interface Props {
  durationMs: number;
  trim: Trim;
  onChange: (trim: Trim) => void;
}

/** Step for screen-reader adjustments. */
const A11Y_STEP_MS = 500;

type Edge = 'start' | 'end';

/** Two handles on a track: drag to set where the clip starts and ends. */
export function TrimBar({ durationMs, trim, onChange }: Props) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const latest = useRef({ trim, width, durationMs, onChange });
  useEffect(() => {
    latest.current = { trim, width, durationMs, onChange };
  });
  const startValue = useRef(0);

  // The handlers read refs only while a finger moves, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [responders] = useState(() => {
    const make = (edge: Edge): PanResponderInstance =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const cur = latest.current.trim;
          startValue.current = edge === 'start' ? cur.startMs : cur.endMs;
        },
        onPanResponderMove: (_, g) => {
          const { trim: cur, width: w, durationMs: d, onChange: change } = latest.current;
          if (w <= 0) return;
          const value = startValue.current + (g.dx / w) * d;
          if (edge === 'start') {
            change({
              ...cur,
              startMs: Math.max(0, Math.min(value, cur.endMs - MIN_TRIM_LENGTH_MS)),
            });
          } else {
            change({
              ...cur,
              endMs: Math.min(d, Math.max(value, cur.startMs + MIN_TRIM_LENGTH_MS)),
            });
          }
        },
      });
    return { start: make('start'), end: make('end') };
  });

  const pos = (ms: number) => (durationMs > 0 ? (ms / durationMs) * width : 0);
  const adjust = (edge: Edge, delta: number) => {
    if (edge === 'start') {
      onChange({
        ...trim,
        startMs: Math.max(0, Math.min(trim.startMs + delta, trim.endMs - MIN_TRIM_LENGTH_MS)),
      });
    } else {
      onChange({
        ...trim,
        endMs: Math.min(
          durationMs,
          Math.max(trim.endMs + delta, trim.startMs + MIN_TRIM_LENGTH_MS),
        ),
      });
    }
  };

  const handle = (edge: Edge) => {
    const ms = edge === 'start' ? trim.startMs : trim.endMs;
    return (
      <View
        {...responders[edge].panHandlers}
        style={[styles.handle, { left: pos(ms) - MIN_TOUCH / 2 }]}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t(edge === 'start' ? 'editor.a11y.trimStart' : 'editor.a11y.trimEnd')}
        accessibilityValue={{ text: formatDuration(ms) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          adjust(edge, e.nativeEvent.actionName === 'increment' ? A11Y_STEP_MS : -A11Y_STEP_MS)
        }
      >
        <View style={styles.grip} />
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View style={styles.base} />
        <View
          style={[
            styles.selected,
            { left: pos(trim.startMs), width: pos(trim.endMs) - pos(trim.startMs) },
          ]}
        />
        {width > 0 && handle('start')}
        {width > 0 && handle('end')}
      </View>
      <View style={styles.labels}>
        <Text style={styles.time}>{formatDuration(trim.startMs)}</Text>
        <Text style={styles.length}>{formatDuration(trim.endMs - trim.startMs)}</Text>
        <Text style={styles.time}>{formatDuration(trim.endMs)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs, paddingHorizontal: MIN_TOUCH / 2 },
  track: { height: MIN_TOUCH, justifyContent: 'center' },
  base: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.border,
  },
  selected: {
    position: 'absolute',
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  handle: {
    position: 'absolute',
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grip: { width: 14, height: 32, borderRadius: 4, backgroundColor: colors.text },
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: colors.textMuted, fontSize: 12, fontVariant: ['tabular-nums'] },
  length: { color: colors.text, fontSize: 12, fontWeight: '700' },
});
