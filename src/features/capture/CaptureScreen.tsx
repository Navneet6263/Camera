import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  useCameraPermission,
  useMicrophonePermission,
  VisionCamera,
} from 'react-native-vision-camera';

import { ProCameraModule } from '@modules/pro-camera';

import { proLenses, type ProCameraInfo } from '@/core';
import type { Project } from '@/db/projectRow';
import { colors, spacing } from '@/ui/theme';

import { useCaptureStore, type CaptureMode } from './captureStore';
import { PermissionGate } from './components/PermissionGate';
import { DualCamera } from './DualCamera';
import { ProCapture } from './pro/ProCapture';
import { SingleCamera } from './SingleCamera';

function supportsDual(): boolean {
  try {
    return VisionCamera.supportsMultiCamSessions;
  } catch {
    return false;
  }
}

export function CaptureScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const camera = useCameraPermission();
  const mic = useMicrophonePermission();
  const hydrated = useCaptureStore((s) => s.hydrated);
  const hydrate = useCaptureStore((s) => s.hydrate);
  const mode = useCaptureStore((s) => s.mode);
  const dualAvailable = useMemo(() => supportsDual(), []);
  const [saved, setSaved] = useState<Project | null>(null);
  const [lenses, setLenses] = useState<ProCameraInfo[]>([]);

  // Pro mode exists only where the Camera2 module reports a lens with manual sensor control.
  const hasCamera = camera.hasPermission;
  useEffect(() => {
    if (!hasCamera || !ProCameraModule) return;
    let active = true;
    ProCameraModule.getCameras()
      .then((all) => {
        if (active) setLenses(proLenses(all));
      })
      .catch((e: unknown) => console.warn('Pro cameras not listed', e));
    return () => {
      active = false;
    };
  }, [hasCamera]);

  const modes = useMemo(() => {
    const list: CaptureMode[] = ['single'];
    if (dualAvailable) list.push('dual');
    if (lenses.length > 0) list.push('pro');
    return list;
  }, [dualAvailable, lenses.length]);

  useEffect(() => {
    hydrate().catch((e: unknown) => console.warn('Capture settings not loaded', e));
  }, [hydrate]);

  // Ask for the microphone once; recording still works silently if it is refused.
  const askedMic = useRef(false);
  const { canRequestPermission: canAskMic, requestPermission: askMic } = mic;
  useEffect(() => {
    if (!camera.hasPermission || !canAskMic || askedMic.current) return;
    askedMic.current = true;
    void askMic();
  }, [camera.hasPermission, canAskMic, askMic]);

  useEffect(() => {
    if (!saved) return;
    const id = setTimeout(() => setSaved(null), 3000);
    return () => clearTimeout(id);
  }, [saved]);

  const onSaved = useCallback((p: Project) => setSaved(p), []);
  const onLibrary = useCallback(() => router.push('/library'), [router]);

  if (!camera.hasPermission) {
    return (
      <PermissionGate
        canAsk={camera.canRequestPermission}
        onAsk={() => void camera.requestPermission()}
      />
    );
  }
  if (!hydrated) return <View style={styles.root} />;

  const props = { micGranted: mic.hasPermission, modes, onSaved, onLibrary };
  return (
    <View style={styles.root}>
      {mode === 'pro' && lenses.length > 0 ? (
        <ProCapture {...props} lenses={lenses} />
      ) : mode === 'dual' && dualAvailable ? (
        <DualCamera {...props} />
      ) : (
        <SingleCamera {...props} />
      )}
      {!mic.hasPermission && (
        <Text style={styles.toast} pointerEvents="none">
          {t('capture.noMic')}
        </Text>
      )}
      {saved && (
        <Text style={styles.toast} accessibilityLiveRegion="polite" pointerEvents="none">
          {saved.captureKind === 'dual' ? t('capture.savedDual') : t('capture.saved')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 150,
    color: colors.text,
    backgroundColor: 'rgba(0,0,0,0.75)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 12,
    overflow: 'hidden',
  },
});
