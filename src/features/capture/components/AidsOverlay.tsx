import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { containRect, maskRuns, type GridSize, type Size } from '@/core';
import { colors } from '@/ui/theme';

import type { AidsFrame } from './FrameAnalyzer';

interface Props {
  container: Size;
  frame: AidsFrame | null;
  unsupported: boolean;
}

const ZEBRA_FILL = 'rgba(255,69,58,0.45)';
const PEAK_FILL = 'rgba(48,209,88,0.45)';

function Cells({ mask, grid, color }: { mask: boolean[]; grid: GridSize; color: string }) {
  return maskRuns(mask, grid).map((run) => (
    <View
      key={`${run.row}-${run.col}`}
      style={[
        styles.cell,
        {
          backgroundColor: color,
          left: `${(run.col * 100) / grid.cols}%`,
          top: `${(run.row * 100) / grid.rows}%`,
          width: `${(run.length * 100) / grid.cols}%`,
          height: `${100 / grid.rows}%`,
        },
      ]}
    />
  ));
}

/** Zebra, focus peaking and histogram drawn over the 'contain' preview. */
export function AidsOverlay({ container, frame, unsupported }: Props) {
  const { t } = useTranslation();
  if (container.width === 0) return null;
  const area = containRect(container, { width: 9, height: 16 });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={[styles.area, { left: area.x, top: area.y, width: area.width, height: area.height }]}
      >
        {frame?.zebra && <Cells mask={frame.zebra} grid={frame.grid} color={ZEBRA_FILL} />}
        {frame?.peaking && <Cells mask={frame.peaking} grid={frame.grid} color={PEAK_FILL} />}
      </View>
      {unsupported && <Text style={styles.note}>{t('capture.aidsUnsupported')}</Text>}
      {frame?.histogram && (
        <View
          style={styles.histogram}
          accessible
          accessibilityLabel={t('capture.a11y.histogramValue', {
            percent: Math.round(frame.clipped * 100),
          })}
        >
          {frame.histogram.map((h, i) => (
            <View key={i} style={[styles.bar, { height: `${Math.max(2, h * 100)}%` }]} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { position: 'absolute', overflow: 'hidden' },
  cell: { position: 'absolute' },
  histogram: {
    position: 'absolute',
    right: 12,
    top: '38%',
    width: 128,
    height: 48,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 1,
    padding: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  bar: { flex: 1, backgroundColor: colors.text, opacity: 0.85 },
  note: {
    position: 'absolute',
    alignSelf: 'center',
    top: '45%',
    color: colors.text,
    fontSize: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 6,
    borderRadius: 6,
  },
});
