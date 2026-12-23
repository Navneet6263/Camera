import { uuid } from 'expo';
import { File, Paths } from 'expo-file-system';
import { useEffect, useMemo, useState } from 'react';

import {
  audioSettings,
  defaultProSettings,
  masterBitrate,
  pickFps,
  pickFpsRange,
  pickResolution,
  proFrameRates,
  proResolutions,
  RESOLUTIONS,
  type ProCameraInfo,
  type ProSettings,
  type ProStats,
  type CodecCapability,
  type ProVideoSpec,
  type ResolutionId,
} from '@/core';
import type { Project } from '@/db/projectRow';
import { getVideoEngine } from '@/services/videoEngine';
import { useSettingsStore } from '@/store/settingsStore';

import { useCaptureStore } from '../captureStore';
import { saveRecording } from '../saveRecording';

export type ProPhase = 'idle' | 'starting' | 'recording' | 'saving';

/** First line only: native errors carry a Java stack trace that means nothing on screen. */
const message = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).trim().split('\n')[0] ?? '';

export interface ProCameraState {
  lens: ProCameraInfo;
  lensId: string;
  setLensId: (id: string) => void;
  resolutions: ResolutionId[];
  resolution: ResolutionId;
  frameRates: number[];
  fps: number;
  spec: ProVideoSpec;
  settings: ProSettings;
  patch: (p: Partial<ProSettings>) => void;
  stats: ProStats | null;
  setStats: (s: ProStats) => void;
  phase: ProPhase;
  startedAt: number | null;
  error: string | null;
  setError: (e: string | null) => void;
  start: (handle: RecorderHandle, rotationDegrees: number) => void;
  stop: (handle: RecorderHandle) => void;
}

export interface RecorderHandle {
  startRecording(path: string, rotationDegrees: number): Promise<void>;
  stopRecording(): Promise<string | null>;
}

export function useProCamera(
  lenses: readonly ProCameraInfo[],
  micGranted: boolean,
  onSaved: (p: Project) => void,
): ProCameraState {
  const prefs = useCaptureStore();
  const preferHevc = useSettingsStore((s) => s.preferHevc);
  const [lensId, setLensIdState] = useState(lenses[0]?.id ?? '');
  const lens = lenses.find((l) => l.id === lensId) ?? (lenses[0] as ProCameraInfo);

  const resolutions = useMemo(() => proResolutions(lens.videoSizes), [lens]);
  const frameRates = useMemo(() => proFrameRates(lens.fpsRanges), [lens]);
  const resolution = pickResolution(resolutions, prefs.resolution) ?? '1080p';
  const fps = pickFps(frameRates, prefs.fps) ?? 30;

  const [codecs, setCodecs] = useState<CodecCapability[]>([]);
  useEffect(() => {
    let active = true;
    getVideoEngine()
      ?.getEncoderCapabilities()
      .then((c) => {
        if (active) setCodecs(c.codecs);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const size = RESOLUTIONS[resolution];
  // HEVC only where the device reports an encoder big enough for this size.
  const hevc =
    preferHevc &&
    codecs.some(
      (c) =>
        c.codec === 'hevc' &&
        Math.max(c.maxWidth, c.maxHeight) >= Math.max(size.width, size.height) &&
        Math.min(c.maxWidth, c.maxHeight) >= Math.min(size.width, size.height),
    );
  const audio = audioSettings();
  const spec = useMemo<ProVideoSpec>(
    () => ({
      width: size.width,
      height: size.height,
      fps,
      codec: hevc ? 'hevc' : 'h264',
      videoBitrate: masterBitrate(resolution, fps, hevc),
      audio: micGranted,
      audioBitrate: audio.bitrate,
      audioSampleRate: audio.sampleRate,
    }),
    [size, fps, hevc, resolution, micGranted, audio.bitrate, audio.sampleRate],
  );

  const [settings, setSettings] = useState<ProSettings>(() => defaultProSettings(lens, fps));
  // A new lens or frame rate starts from automatic settings valid for it.
  const settingsKey = `${lens.id}@${fps}`;
  const [appliedKey, setAppliedKey] = useState(settingsKey);
  if (appliedKey !== settingsKey) {
    setAppliedKey(settingsKey);
    setSettings(defaultProSettings(lens, fps));
  }

  const [stats, setStats] = useState<ProStats | null>(null);
  const [phase, setPhase] = useState<ProPhase>('idle');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const patch = (p: Partial<ProSettings>) => {
    setSettings((s) => {
      const next = { ...s, ...p };
      const range = pickFpsRange(lens.fpsRanges, fps);
      return range ? { ...next, fpsMin: range.min, fpsMax: range.max } : next;
    });
  };

  const start = (handle: RecorderHandle, rotationDegrees: number) => {
    if (phase !== 'idle') return;
    setError(null);
    setPhase('starting');
    const path = new File(Paths.cache, `pro-${uuid.v4()}.mp4`).uri.replace(/^file:\/\//, '');
    handle
      .startRecording(path, rotationDegrees)
      .then(() => {
        setStartedAt(Date.now());
        setPhase('recording');
      })
      .catch((e: unknown) => {
        setError(message(e));
        setPhase('idle');
      });
  };

  const stop = (handle: RecorderHandle) => {
    if (phase !== 'recording') return;
    const began = startedAt ?? Date.now();
    setPhase('saving');
    handle
      .stopRecording()
      .then(async (path) => {
        if (!path) throw new Error('Nothing was recorded');
        const project = await saveRecording({
          path,
          durationSec: (Date.now() - began) / 1000,
          width: spec.width,
          height: spec.height,
          fps: spec.fps,
        });
        onSaved(project);
      })
      .catch((e: unknown) => setError(message(e)))
      .finally(() => {
        setStartedAt(null);
        setPhase('idle');
      });
  };

  return {
    lens,
    lensId: lens.id,
    setLensId: (id) => {
      if (phase === 'idle') setLensIdState(id);
    },
    resolutions,
    resolution,
    frameRates,
    fps,
    spec,
    settings,
    patch,
    stats,
    setStats,
    phase,
    startedAt,
    error,
    setError,
    start,
    stop,
  };
}
