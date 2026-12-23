/**
 * Front and back cameras recording at the same time (one tap, two files).
 * Uses VisionCamera's multi-cam session. On Android this needs the
 * FEATURE_CAMERA_CONCURRENT system feature, and VisionCamera 5.2 applies no
 * fps/HDR/stabilisation constraints in multi-cam mode, so those controls hide.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  CommonResolutions,
  NativePreviewView,
  useOrientation,
  VisionCamera,
  type CameraPreviewOutput,
  type CameraSession,
  type CameraVideoOutput,
} from 'react-native-vision-camera';

import { masterBitrate } from '@/core';
import type { Project } from '@/db/projectRow';
import { useAppActive } from '@/services/useAppActive';
import { Button } from '@/ui/Button';
import { colors, spacing } from '@/ui/theme';

import { CaptureChrome } from './CaptureChrome';
import { useCaptureStore, type CaptureMode } from './captureStore';
import { useRecorder } from './hooks/useRecorder';

type DualState =
  | { kind: 'starting' }
  | { kind: 'unsupported' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; previews: CameraPreviewOutput[]; videos: CameraVideoOutput[] };

interface Props {
  micGranted: boolean;
  modes: readonly CaptureMode[];
  onSaved: (project: Project) => void;
  onLibrary: () => void;
}

const DUAL_FPS = 30;

export function DualCamera({ micGranted, modes, onSaved, onLibrary }: Props) {
  const { t } = useTranslation();
  const setPrefs = useCaptureStore((s) => s.set);
  const [state, setState] = useState<DualState>({ kind: 'starting' });
  const session = useRef<CameraSession | null>(null);
  // Native output objects; kept in a ref because their orientation is set imperatively.
  const videoOutputs = useRef<CameraVideoOutput[]>([]);
  const orientation = useOrientation('device');
  const appActive = useAppActive();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const factory = await VisionCamera.createDeviceFactory();
      const pair = factory.supportedMultiCamDeviceCombinations.find(
        (combo) =>
          combo.some((d) => d.position === 'back') && combo.some((d) => d.position === 'front'),
      );
      const back = pair?.find((d) => d.position === 'back');
      const front = pair?.find((d) => d.position === 'front');
      if (!back || !front) {
        if (!cancelled) setState({ kind: 'unsupported' });
        return;
      }
      const previews = [VisionCamera.createPreviewOutput(), VisionCamera.createPreviewOutput()];
      const videos = [
        VisionCamera.createVideoOutput({
          targetResolution: CommonResolutions.FHD_16_9,
          enableAudio: micGranted,
        }),
        // One audio track is enough; both files share the same moment.
        VisionCamera.createVideoOutput({
          targetResolution: CommonResolutions.FHD_16_9,
          enableAudio: false,
        }),
      ];
      const s = await VisionCamera.createCameraSession(true);
      session.current = s;
      const outputsFor = (i: number) => [
        { output: previews[i] as CameraPreviewOutput, mirrorMode: 'auto' as const },
        { output: videos[i] as CameraVideoOutput, mirrorMode: 'auto' as const },
      ];
      await s.configure([
        { input: back, outputs: outputsFor(0), constraints: [] },
        { input: front, outputs: outputsFor(1), constraints: [] },
      ]);
      await s.start();
      videoOutputs.current = videos;
      if (!cancelled) setState({ kind: 'ready', previews, videos });
    })().catch((e: unknown) => {
      if (!cancelled)
        setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    });
    return () => {
      cancelled = true;
      session.current?.stop().catch(() => undefined);
      session.current = null;
    };
  }, [micGranted]);

  // Pause the cameras in the background and resume when the app returns.
  useEffect(() => {
    const s = session.current;
    if (!s || state.kind !== 'ready') return;
    (appActive ? s.start() : s.stop()).catch(() => undefined);
  }, [appActive, state.kind]);

  useEffect(() => {
    if (state.kind !== 'ready' || !orientation) return;
    applyOrientation(videoOutputs.current, orientation);
  }, [orientation, state.kind]);

  const targets = useMemo(
    () =>
      state.kind === 'ready'
        ? state.videos.map((output) => ({ output, width: 1920, height: 1080, fps: DUAL_FPS }))
        : [],
    [state],
  );
  const rec = useRecorder(targets, onSaved);

  if (state.kind !== 'ready') {
    const text =
      state.kind === 'starting'
        ? t('common.loading')
        : state.kind === 'unsupported'
          ? t('capture.dualUnsupported')
          : `${t('capture.dualFailed')}\n${state.message}`;
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{text}</Text>
        {state.kind !== 'starting' && (
          <Button label={t('capture.backToSingle')} onPress={() => setPrefs({ mode: 'single' })} />
        )}
      </View>
    );
  }

  return (
    <CaptureChrome
      caps={null}
      resolution="1080p"
      fps={DUAL_FPS}
      dynamicRange="sdr"
      bitrate={masterBitrate('1080p', DUAL_FPS, false) * 2}
      zoom={1}
      landscape={orientation === 'left' || orientation === 'right'}
      rec={rec}
      modes={modes}
      controller={undefined}
      notice={t('capture.dualNote')}
      onZoom={() => undefined}
      onMeteringLock={async () => undefined}
      onLibrary={onLibrary}
    >
      <NativePreviewView
        style={StyleSheet.absoluteFill}
        previewOutput={state.previews[0]}
        resizeMode="contain"
      />
      <View style={styles.pip} accessibilityLabel={t('capture.a11y.frontPreview')}>
        <NativePreviewView
          style={styles.fill}
          previewOutput={state.previews[1]}
          resizeMode="cover"
        />
      </View>
    </CaptureChrome>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  message: { color: colors.text, fontSize: 16, textAlign: 'center' },
  pip: {
    position: 'absolute',
    right: spacing.md,
    top: 140,
    width: 110,
    height: 196,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.text,
  },
  fill: { flex: 1 },
});

/** Native outputs are mutable host objects; the orientation is set on them imperatively. */
function applyOrientation(
  outputs: readonly CameraVideoOutput[],
  orientation: CameraVideoOutput['outputOrientation'],
): void {
  for (const output of outputs) output.outputOrientation = orientation;
}
