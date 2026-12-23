import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { CameraController } from 'react-native-vision-camera';

import type { DynamicRangeId, ResolutionId } from '@/core';
import { useFreeSpace } from '@/services/useFreeSpace';
import { useThermalState } from '@/services/useThermalState';
import { colors, spacing } from '@/ui/theme';

import { useCaptureStore, type CaptureMode } from './captureStore';
import { AidsOverlay } from './components/AidsOverlay';
import type { AidsResult } from './components/FrameAnalyzer';
import { Overlays } from './components/Overlays';
import { ProPanel } from './components/ProPanel';
import { RecordingHud } from './components/RecordingHud';
import { ShutterBar } from './components/ShutterBar';
import { Teleprompter } from './components/Teleprompter';
import { TopBar } from './components/TopBar';
import { ZoomBar } from './components/ZoomBar';
import type { DeviceCaps } from './deviceCaps';
import { useHorizon } from './hooks/useHorizon';
import type { RecorderState } from './hooks/useRecorder';

interface Props {
  children: ReactNode;
  /** Null in dual mode, where format controls are not available. */
  caps: DeviceCaps | null;
  resolution: ResolutionId;
  fps: number;
  dynamicRange: DynamicRangeId;
  bitrate: number;
  zoom: number;
  landscape: boolean;
  rec: RecorderState;
  modes: readonly CaptureMode[];
  controller: CameraController | undefined;
  notice: string | null;
  onZoom: (zoom: number) => void;
  onMeteringLock: (locked: boolean) => Promise<void>;
  onLibrary: () => void;
  /** Latest zebra / peaking / histogram result; null when no aid is on. */
  aids?: AidsResult | null;
}

/** Everything drawn around and over the camera preview. */
export function CaptureChrome(p: Props) {
  const prefs = useCaptureStore();
  const setPrefs = useCaptureStore((s) => s.set);
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const [proOpen, setProOpen] = useState(false);
  const roll = useHorizon(prefs.level);
  const thermal = useThermalState();
  const free = useFreeSpace();
  const recording = p.rec.phase === 'recording';

  return (
    <View style={styles.root} onLayout={(e) => setLayout(e.nativeEvent.layout)}>
      {p.children}
      <Overlays
        container={layout}
        landscape={p.landscape}
        showZones={prefs.safeZones}
        showGrid={prefs.grid}
        roll={roll}
      />
      {p.aids && (
        <AidsOverlay
          container={layout}
          frame={p.aids.kind === 'frame' ? p.aids.frame : null}
          unsupported={p.aids.kind === 'unsupported'}
        />
      )}
      <SafeAreaView style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View style={styles.top} pointerEvents="box-none">
          {p.caps && (
            <TopBar
              caps={p.caps}
              prefs={prefs}
              resolution={p.resolution}
              fps={p.fps}
              dynamicRange={p.dynamicRange}
              proOpen={proOpen}
              disabled={p.rec.phase !== 'idle'}
              onChange={setPrefs}
              onTogglePro={() => setProOpen((o) => !o)}
            />
          )}
          {prefs.teleprompter && (
            <Teleprompter
              script={prefs.script}
              speed={prefs.scrollSpeed}
              running={recording}
              onChange={setPrefs}
            />
          )}
          {proOpen && p.caps && (
            <ProPanel
              caps={p.caps}
              controller={p.controller}
              fps={p.fps}
              exposureBias={prefs.exposureBias}
              onExposureBias={(v) => setPrefs({ exposureBias: v })}
              onMeteringLock={p.onMeteringLock}
              aids={prefs}
              onAids={p.rec.phase === 'idle' ? setPrefs : null}
            />
          )}
          {(p.notice || p.rec.error) && (
            <Text style={styles.notice} accessibilityLiveRegion="polite">
              {p.rec.error ?? p.notice}
            </Text>
          )}
        </View>
        <View style={styles.bottom} pointerEvents="box-none">
          <RecordingHud
            recording={recording}
            elapsedMs={p.rec.elapsedMs}
            freeBytes={free}
            bitrate={p.bitrate}
            thermal={thermal}
            resolution={p.resolution}
            onSwitchTo1080p={() => setPrefs({ resolution: '1080p' })}
          />
          {p.caps && <ZoomBar lens={p.caps.lens} zoom={p.zoom} onZoom={p.onZoom} />}
          <ShutterBar
            phase={p.rec.phase}
            mode={prefs.mode}
            modes={p.modes}
            onRecord={() => void p.rec.start(prefs.timer)}
            onStop={() => void p.rec.stop()}
            onCancelCountdown={p.rec.cancelCountdown}
            onMode={(mode) => setPrefs({ mode })}
            onLibrary={p.onLibrary}
          />
        </View>
      </SafeAreaView>
      {p.rec.phase === 'countdown' && (
        <View style={styles.countdown} pointerEvents="none">
          <Text style={styles.countdownText} accessibilityLiveRegion="assertive">
            {p.rec.countdown}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: { gap: spacing.sm, paddingTop: spacing.sm },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: spacing.lg, gap: spacing.md },
  notice: {
    alignSelf: 'center',
    color: colors.text,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 8,
    fontSize: 12,
  },
  countdown: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownText: { color: colors.text, fontSize: 120, fontWeight: '800' },
});
