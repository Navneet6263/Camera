import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, MIN_TOUCH } from './theme';

interface Props {
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  /** Spoken names of the two buttons, e.g. "Lower ISO". */
  minusLabel: string;
  plusLabel: string;
}

/** Precise −/+ control; easier with gloves and screen readers than a slider. */
export function Stepper(p: Props) {
  return (
    <View style={styles.row} accessible={false}>
      <Text style={styles.label}>{p.label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={p.minusLabel}
        onPress={p.onMinus}
        style={styles.btn}
      >
        <Text style={styles.btnText}>−</Text>
      </Pressable>
      <Text style={styles.value} accessibilityLiveRegion="polite">
        {p.value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={p.plusLabel}
        onPress={p.onPlus}
        style={styles.btn}
      >
        <Text style={styles.btnText}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { color: colors.textMuted, width: 72, fontSize: 13 },
  btn: {
    width: MIN_TOUCH - 8,
    height: MIN_TOUCH - 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: colors.text, fontSize: 20, fontWeight: '700' },
  value: { color: colors.text, minWidth: 64, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
