import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useVideoOutput,
  type CameraController,
  type CameraFrameOutput,
  type CameraRef,
} from 'react-native-vision-camera';

import {
  masterBitrate,
  cameraErrorText,
  pickFps,
  pickResolution,
  RESOLUTIONS,
  ZEBRA_LEVELS_IRE,
  type ZebraLevel,
} from '@/core';
import type { Project } from '@/db/projectRow';
import { useAppActive } from '@/services/useAppActive';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/ui/theme';

import { cameraConstraints, TARGET_RESOLUTION } from './cameraConfig';
import { CaptureChrome } from './CaptureChrome';
import { useCaptureStore, type CaptureMode } from './captureStore';
import { FrameAnalyzer, type AidsResult } from './components/FrameAnalyzer';
import { readDeviceCaps } from './deviceCaps';
import { useRecorder } from './hooks/useRecorder';

interface Props {
  micGranted: boolean;
  modes: readonly CaptureMode[];
  onSaved: (project: Project) => void;
  onLibrary: () => void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** How long a camera error stays on screen. */
const ERROR_VISIBLE_MS = 6000;

export function SingleCamera({ micGranted, modes, onSaved, onLibrary }: Props) {
  const { t } = useTranslation();
  const prefs = useCaptureStore();
  const preferHevc = useSettingsStore((s) => s.preferHevc);
  const device = useCameraDevice('back');
  const caps = useMemo(() => (device ? readDeviceCaps(device) : null), [device]);

  const resolution = (caps && pickResolution(caps.resolutions, prefs.resolution)) ?? '1080p';
  const fps = (caps && pickFps(caps.fps, prefs.fps)) ?? 30;
  const dynamicRange = caps?.dynamicRanges.includes(prefs.dynamicRange)
    ? prefs.dynamicRange
    : 'sdr';
  // 10-bit HDR needs HEVC; otherwise follow the user's setting.
  const hevc = preferHevc || dynamicRange !== 'sdr';
  const bitrate = masterBitrate(resolution, fps, hevc);

  const videoOutput = useVideoOutput({
    targetResolution: TARGET_RESOLUTION[resolution],
    enableAudio: micGranted,
    targetBitRate: bitrate,
  });
  const constraints = useMemo(
    () =>
      cameraConstraints({
        fps,
        stabilization: prefs.stabilization && caps?.stabilization === true,
        dynamicRange,
        resolutionBias: videoOutput,
      }),
    [fps, prefs.stabilization, caps?.stabilization, dynamicRange, videoOutput],
  );

  const size = RESOLUTIONS[resolution];
  const targets = useMemo(
    () => [{ output: videoOutput, width: size.width, height: size.height, fps }],
    [videoOutput, size, fps],
  );
  const rec = useRecorder(targets, onSaved);

  // Exposure / focus aids run on a separate small frame output, attached only while on.
  const aidsOn = prefs.zebra || prefs.peaking || prefs.histogram;
  const zebraIre = ZEBRA_LEVELS_IRE.includes(prefs.zebraIre as ZebraLevel) ? prefs.zebraIre : 100;
  const [analysisOutput, setAnalysisOutput] = useState<CameraFrameOutput | null>(null);
  const [aids, setAids] = useState<AidsResult | null>(null);
  const outputs = useMemo(
    () => (aidsOn && analysisOutput ? [videoOutput, analysisOutput] : [videoOutput]),
    [aidsOn, analysisOutput, videoOutput],
  );

  const cameraRef = useRef<CameraRef>(null);
  const [zoom, setZoom] = useState(1);
  const [controller, setController] = useState<CameraController | undefined>();
  const [landscape, setLandscape] = useState(false);
  const [selectedFps, setSelectedFps] = useState<number | undefined>();
  const [cameraError, setCameraErrorText] = useState<string | null>(null);
  // Raw native messages become one readable line; harmless start-up errors are dropped.
  const setCameraError = useCallback((raw: string) => {
    const text = cameraErrorText(raw);
    if (text) setCameraErrorText(text);
  }, []);
  useEffect(() => {
    if (!cameraError) return;
    const id = setTimeout(() => setCameraErrorText(null), ERROR_VISIBLE_MS);
    return () => clearTimeout(id);
  }, [cameraError]);
  const isFocused = useIsFocused();
  const appActive = useAppActive();

  // Native pinch changes zoom without telling JS; read it for the zoom buttons.
  // The controller is also re-read here because it changes when the lens is switched.
  useEffect(() => {
    const id = setInterval(() => {
      const c = cameraRef.current?.controller;
      setController(c);
      const z = c?.zoom;
      if (z !== undefined) setZoom((prev) => (Math.abs(prev - z) > 0.01 ? z : prev));
    }, 300);
    return () => clearInterval(id);
  }, []);

  const onConfigured = useCallback(() => {
    setController(cameraRef.current?.controller);
    const codecs = videoOutput.getSupportedVideoCodecs();
    const codec = hevc && codecs.includes('h265') ? 'h265' : 'h264';
    videoOutput.setOutputSettings({ codec }).catch((e: unknown) => setCameraError(message(e)));
  }, [videoOutput, hevc, setCameraError]);

  const onZoom = useCallback(
    (z: number) => {
      // Animated, so a lens change while recording looks smooth.
      cameraRef.current?.startZoomAnimation(z, 4).catch((e: unknown) => setCameraError(message(e)));
    },
    [setCameraError],
  );

  const onMeteringLock = useCallback(async (locked: boolean) => {
    const cam = cameraRef.current;
    if (!cam) return;
    if (!locked) return cam.resetFocus();
    const preview = cam.preview;
    if (!preview) return;
    const centre = cam.convertCameraPointToViewPoint({ x: 0.5, y: 0.5 });
    await cam.focusTo(centre, {
      modes: ['AE', 'AF', 'AWB'],
      adaptiveness: 'locked',
      autoResetAfter: null,
    });
  }, []);

  if (!device || !caps) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>{t('capture.noCamera')}</Text>
      </View>
    );
  }

  return (
    <CaptureChrome
      caps={caps}
      resolution={resolution}
      fps={fps}
      dynamicRange={dynamicRange}
      bitrate={bitrate}
      zoom={zoom}
      landscape={landscape}
      rec={rec}
      modes={modes}
      controller={controller}
      notice={
        cameraError ??
        (selectedFps !== undefined && selectedFps !== fps
          ? t('capture.fpsAdjusted', { fps: selectedFps })
          : null)
      }
      onZoom={onZoom}
      onMeteringLock={onMeteringLock}
      onLibrary={onLibrary}
      aids={aidsOn ? aids : null}
    >
      {aidsOn && (
        <FrameAnalyzer
          zebraIre={prefs.zebra ? zebraIre : null}
          peaking={prefs.peaking}
          histogram={prefs.histogram}
          onOutput={setAnalysisOutput}
          onResult={setAids}
        />
      )}
      <Camera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        isActive={isFocused && appActive}
        device={device}
        outputs={outputs}
        constraints={constraints}
        exposure={caps.exposureBias ? prefs.exposureBias : undefined}
        torchMode={prefs.torch && caps.torch ? 'on' : 'off'}
        enableNativeZoomGesture
        enableNativeTapToFocusGesture
        resizeMode="contain"
        onConfigured={onConfigured}
        onSessionConfigSelected={(c) => setSelectedFps(c.selectedFPS)}
        onUIRotationChanged={(r) => setLandscape(Math.abs(r) % 180 === 90)}
        onError={(e) => setCameraError(e.message)}
      />
    </CaptureChrome>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  message: { color: colors.text, fontSize: 16, textAlign: 'center' },
});
