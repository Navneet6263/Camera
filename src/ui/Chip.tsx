import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, MIN_TOUCH, spacing } from './theme';

interface Props {
  label: string;
  /** Spoken label when the visible text is short (e.g. "4K"). */
  accessibilityLabel: string;
  accessibilityHint?: string;
  selected?: boolean;
  onPress: () => void;
}

/** Compact camera control: a toggle or a value that cycles on press. */
export function Chip({ label, accessibilityLabel, accessibilityHint, selected, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      <Text style={[styles.text, selected && styles.selectedText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: MIN_TOUCH - 12,
    minWidth: MIN_TOUCH - 8,
    paddingHorizontal: spacing.sm,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: { backgroundColor: colors.accent },
  pressed: { opacity: 0.7 },
  text: { color: colors.text, fontSize: 13, fontWeight: '700' },
  selectedText: { color: '#000' },
});
