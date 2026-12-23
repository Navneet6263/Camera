import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProCameraView, type ProCameraHandle } from '@modules/pro-camera';

import { equivalentFocalLength, recordingRotation, type ProCameraInfo } from '@/core';
import type { Project } from '@/db/projectRow';
import { useAppActive } from '@/services/useAppActive';
import { useFreeSpace } from '@/services/useFreeSpace';
import { useThermalState } from '@/services/useThermalState';
import { Chip } from '@/ui/Chip';
import { colors, spacing } from '@/ui/theme';

import { useCaptureStore, type CaptureMode } from '../captureStore';
import { Overlays } from '../components/Overlays';
import { RecordingHud } from '../components/RecordingHud';
import { ShutterBar } from '../components/ShutterBar';
import { useDeviceRotation } from '../hooks/useDeviceRotation';
import { useHorizon } from '../hooks/useHorizon';
import { AudioMeter } from './AudioMeter';
import { ProDial } from './ProDial';
import { ProHud, type ProParam } from './ProHud';
import { useProCamera } from './useProCamera';

interface Props {
  /** Back cameras with manual control, from proLenses(); never empty. */
  lenses: readonly ProCameraInfo[];
  micGranted: boolean;
  modes: readonly CaptureMode[];
  onSaved: (project: Project) => void;
  onLibrary: () => void;
}

/** Camera2 capture with every exposure parameter under the user's control. */
export function ProCapture(p: Props) {
  const { t } = useTranslation();
  const prefs = useCaptureStore();
  const setPrefs = useCaptureStore((s) => s.set);
  const pro = useProCamera(p.lenses, p.micGranted, p.onSaved);
  const ref = useRef<ProCameraHandle>(null);
  const [open, setOpen] = useState<ProParam | null>(null);
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const focused = useIsFocused();
  const appActive = useAppActive();
  const rotation = useDeviceRotation(true);
  const roll = useHorizon(prefs.level);
  const free = useFreeSpace();
  const thermal = useThermalState();
  const recording = pro.phase === 'recording';

  // Leaving the app or the screen ends the take cleanly instead of losing it.
  const { phase, stop } = pro;
  useEffect(() => {
    if ((!appActive || !focused) && phase === 'recording' && ref.current) stop(ref.current);
  }, [appActive, focused, phase, stop]);

  const onRecord = () => {
    if (!ref.current) return;
    setOpen(null);
    pro.start(ref.current, recordingRotation(pro.lens.sensorOrientation, rotation));
  };

  return (
    <View style={styles.root} onLayout={(e) => setLayout(e.nativeEvent.layout)}>
      <ProCameraView
        ref={ref}
        style={StyleSheet.absoluteFill}
        cameraId={pro.lensId}
        active={focused && appActive}
        videoSpec={pro.spec}
        settings={pro.settings}
        onStats={(e) => pro.setStats(e.nativeEvent)}
        onCameraError={(e) => pro.setError(e.nativeEvent.message)}
        onReady={() => pro.setError(null)}
      />
      <Overlays
        container={layout}
        landscape={rotation === 90 || rotation === 270}
        showZones={prefs.safeZones}
        showGrid={prefs.grid}
        roll={roll}
      />
      <SafeAreaView style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <ProHud
          lens={pro.lens}
          resolution={pro.resolution}
          fps={pro.fps}
          codec={pro.spec.codec}
          settings={pro.settings}
          stats={pro.stats}
          recording={recording}
          startedAt={pro.startedAt}
          open={open}
          onOpen={setOpen}
        />
        {open && (
          <ProDial
            param={open}
            lens={pro.lens}
            settings={pro.settings}
            stats={pro.stats}
            resolutions={pro.resolutions}
            resolution={pro.resolution}
            frameRates={pro.frameRates}
            fps={pro.fps}
            recording={pro.phase !== 'idle'}
            onPatch={pro.patch}
            onFormat={setPrefs}
          />
        )}
        {pro.error && (
          <Text style={styles.notice} accessibilityLiveRegion="polite">
            {t('pro.error', { message: pro.error })}
          </Text>
        )}
        <View style={styles.bottom} pointerEvents="box-none">
          <RecordingHud
            recording={recording}
            hideTime
            elapsedMs={0}
            freeBytes={free}
            bitrate={pro.spec.videoBitrate + (pro.spec.audio ? pro.spec.audioBitrate : 0)}
            thermal={thermal}
            resolution={pro.resolution}
            onSwitchTo1080p={() => setPrefs({ resolution: '1080p' })}
          />
          <View style={styles.strip}>
            <AudioMeter peak={pro.stats?.audioPeak ?? -1} enabled={pro.spec.audio} />
            {p.lenses.length > 1 && !recording && (
              <View style={styles.lenses}>
                {p.lenses.map((lens) => {
                  const mm = equivalentFocalLength(lens);
                  const label = mm ? `${mm}mm` : lens.id;
                  return (
                    <Chip
                      key={lens.id}
                      label={label}
                      selected={lens.id === pro.lensId}
                      accessibilityLabel={
                        mm ? t('pro.a11y.lens', { mm }) : t('pro.a11y.lensId', { id: lens.id })
                      }
                      onPress={() => pro.setLensId(lens.id)}
                    />
                  );
                })}
              </View>
            )}
          </View>
          <ShutterBar
            phase={pro.phase === 'starting' ? 'saving' : pro.phase}
            mode="pro"
            modes={p.modes}
            onRecord={onRecord}
            onStop={() => ref.current && pro.stop(ref.current)}
            onCancelCountdown={() => undefined}
            onMode={(mode) => setPrefs({ mode })}
            onLibrary={p.onLibrary}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: spacing.lg, gap: spacing.md },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 8,
    backgroundColor: 'rgba(10,10,12,0.82)',
  },
  lenses: { flexDirection: 'row', gap: spacing.xs },
  notice: {
    alignSelf: 'center',
    marginTop: spacing.sm,
    color: colors.text,
    backgroundColor: 'rgba(255,69,58,0.85)',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 8,
    fontSize: 12,
  },
});
