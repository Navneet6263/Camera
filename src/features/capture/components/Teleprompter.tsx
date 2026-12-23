import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { formatDuration, readingTimeMs, TELEPROMPTER_SPEEDS } from '@/core';
import { Button } from '@/ui/Button';
import { Chip } from '@/ui/Chip';
import { colors, spacing } from '@/ui/theme';

interface Props {
  script: string;
  speed: number;
  /** Scrolls while true (recording); rewinds when recording stops. */
  running: boolean;
  onChange: (patch: { script?: string; scrollSpeed?: number }) => void;
}

/** Speaking rate used only for the "about N min" hint; adjustable later. */
const WORDS_PER_MINUTE = 140;

/** Sits at the top of the screen, close to the lens, so eyes stay near the camera. */
export function Teleprompter({ script, speed, running, onChange }: Props) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(script);
  const [boxH, setBoxH] = useState(0);
  const [textH, setTextH] = useState(0);
  const [offset] = useState(() => new Animated.Value(0));
  const current = useRef(0);

  useEffect(() => {
    const id = offset.addListener(({ value }) => (current.current = value));
    return () => offset.removeListener(id);
  }, [offset]);

  useEffect(() => {
    const max = Math.max(0, textH - boxH);
    if (!running) {
      offset.stopAnimation();
      offset.setValue(0);
      return;
    }
    const remaining = max - current.current;
    if (remaining <= 0) return;
    const anim = Animated.timing(offset, {
      toValue: max,
      duration: (remaining / speed) * 1000,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [running, speed, textH, boxH, offset]);

  const speedIndex = Math.max(
    0,
    TELEPROMPTER_SPEEDS.indexOf(speed as (typeof TELEPROMPTER_SPEEDS)[number]),
  );
  const cycleSpeed = () =>
    onChange({ scrollSpeed: TELEPROMPTER_SPEEDS[(speedIndex + 1) % TELEPROMPTER_SPEEDS.length] });

  return (
    <View style={styles.wrap}>
      <Pressable
        style={styles.box}
        onLayout={(e) => setBoxH(e.nativeEvent.layout.height)}
        onPress={() => {
          if (running) return;
          setDraft(script);
          setEditing(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={t('capture.prompterEdit')}
      >
        <Animated.View style={{ transform: [{ translateY: Animated.multiply(offset, -1) }] }}>
          <Text style={styles.text} onLayout={(e) => setTextH(e.nativeEvent.layout.height)}>
            {script.trim() === '' ? t('capture.prompterEmpty') : script}
          </Text>
        </Animated.View>
      </Pressable>
      <View style={styles.controls}>
        <Chip
          label={t('capture.prompterSpeed', { value: speedIndex + 1 })}
          accessibilityLabel={t('capture.a11y.prompterSpeed', { value: speedIndex + 1 })}
          onPress={cycleSpeed}
        />
        <Text style={styles.hint}>
          {t('capture.prompterTime', {
            time: formatDuration(readingTimeMs(script, WORDS_PER_MINUTE)),
          })}
        </Text>
      </View>
      <Modal visible={editing} animationType="slide" onRequestClose={() => setEditing(false)}>
        <View style={styles.editor}>
          <Text style={styles.editorTitle} accessibilityRole="header">
            {t('capture.prompterEdit')}
          </Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            style={styles.input}
            placeholder={t('capture.prompterPlaceholder')}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={t('capture.prompterEdit')}
          />
          <Button
            label={t('common.save')}
            onPress={() => {
              onChange({ script: draft });
              setEditing(false);
            }}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: spacing.md, gap: spacing.xs },
  box: {
    height: 120,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    padding: spacing.sm,
  },
  text: { color: colors.text, fontSize: 22, lineHeight: 30, fontWeight: '600' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hint: { color: colors.textMuted, fontSize: 12 },
  editor: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.md,
    gap: spacing.md,
    paddingTop: 48,
  },
  editorTitle: { color: colors.text, fontSize: 20, fontWeight: '700' },
  input: {
    flex: 1,
    color: colors.text,
    fontSize: 18,
    textAlignVertical: 'top',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: spacing.md,
  },
});
