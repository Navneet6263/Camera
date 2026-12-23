import { StyleSheet, Text, View } from 'react-native';

import { containRect, isLevel, safeZones, transposeRect, type Size } from '@/core';
import { colors } from '@/ui/theme';

/** Aspects shown at the same time so the subject stays inside every platform's frame. */
const ZONES = {
  '9:16': { width: 9, height: 16 },
  '4:5': { width: 4, height: 5 },
  '1:1': { width: 1, height: 1 },
  '16:9': { width: 16, height: 9 },
} as const;

const ZONE_COLORS: Record<keyof typeof ZONES, string> = {
  '9:16': '#FF453A',
  '4:5': '#FFD60A',
  '1:1': '#30D158',
  '16:9': '#64D2FF',
};

interface Props {
  container: Size;
  /** True when the recording is landscape (phone held sideways). */
  landscape: boolean;
  showZones: boolean;
  showGrid: boolean;
  roll: number | null;
}

/** Drawn over the 'contain' preview; never takes touches. */
export function Overlays({ container, landscape, showZones, showGrid, roll }: Props) {
  if (container.width === 0) return null;
  const portraitFrame = { width: 9, height: 16 };
  const frame = containRect(container, portraitFrame);
  const zones = safeZones(landscape ? { width: 16, height: 9 } : portraitFrame, ZONES);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={[
          styles.frame,
          { left: frame.x, top: frame.y, width: frame.width, height: frame.height },
        ]}
      >
        {showGrid &&
          [1, 2].map((i) => (
            <View key={`grid${i}`} style={StyleSheet.absoluteFill}>
              <View style={[styles.gridV, { left: `${(i * 100) / 3}%` }]} />
              <View style={[styles.gridH, { top: `${(i * 100) / 3}%` }]} />
            </View>
          ))}
        {showZones &&
          (Object.keys(ZONES) as (keyof typeof ZONES)[]).map((key) => {
            const r = landscape ? transposeRect(zones[key]) : zones[key];
            return (
              <View
                key={key}
                style={[
                  styles.zone,
                  {
                    borderColor: ZONE_COLORS[key],
                    left: `${r.x * 100}%`,
                    top: `${r.y * 100}%`,
                    width: `${r.width * 100}%`,
                    height: `${r.height * 100}%`,
                  },
                ]}
              >
                <Text style={[styles.zoneLabel, { color: ZONE_COLORS[key] }]}>{key}</Text>
              </View>
            );
          })}
        {roll !== null && (
          <View style={styles.levelWrap}>
            <View
              style={[
                styles.level,
                isLevel(roll) && styles.levelOk,
                { transform: [{ rotate: `${-roll}deg` }] },
              ]}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const line = 'rgba(255,255,255,0.35)';
const styles = StyleSheet.create({
  frame: { position: 'absolute' },
  gridV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: line,
  },
  gridH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: line,
  },
  zone: { position: 'absolute', borderWidth: 1.5, borderStyle: 'dashed' },
  zoneLabel: { fontSize: 10, fontWeight: '700', margin: 2 },
  levelWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  level: { width: 120, height: 2, backgroundColor: colors.text, opacity: 0.8 },
  levelOk: { backgroundColor: '#30D158', opacity: 1 },
});
