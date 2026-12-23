import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useMemo, useState } from 'react';

import {
  clampTrim,
  ENVELOPE_WINDOW_MS,
  fullTrim,
  planEditorExport,
  takeBounds,
  type FrameImage,
  type LoudnessEnvelope,
  type OneShootPlan,
  type Point,
  type PresetId,
  type Speed,
  type Trim,
} from '@/core';
import type { Project } from '@/db/projectRow';
import { getProject } from '@/db/projectsRepo';
import { projectMedia } from '@/db/projectRow';
import { getVideoEngine } from '@/services/videoEngine';

/** Longer side of the editor preview frame, in pixels. */
const PREVIEW_SIZE = 720;

export type LoadState<T> =
  { kind: 'loading' } | { kind: 'ready'; value: T } | { kind: 'error'; message: string };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function framesDir(): Directory {
  const dir = new Directory(Paths.cache, 'frames');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export interface EditorState {
  project: LoadState<Project>;
  frame: LoadState<FrameImage>;
  presetIds: PresetId[];
  togglePreset: (id: PresetId) => void;
  cropCenters: Partial<Record<PresetId, Point>>;
  setCropCenter: (id: PresetId, center: Point) => void;
  trim: Trim;
  setTrim: (trim: Trim) => void;
  /** Trim start and end to the sound of the take (cuts walking to and from the phone). */
  autoTrim: boolean;
  setAutoTrim: (on: boolean) => void;
  /** True when the trim shown came from auto-trim. */
  trimIsAuto: boolean;
  speed: Speed;
  setSpeed: (speed: Speed) => void;
  removeSilences: boolean;
  setRemoveSilences: (on: boolean) => void;
  multicam: boolean;
  setMulticam: (on: boolean) => void;
  splitLongClips: boolean;
  setSplitLongClips: (on: boolean) => void;
  /** Audio analysis, started when a smart option needs it. */
  envelope: LoadState<LoudnessEnvelope> | null;
  plan: OneShootPlan | null;
}

export function useEditor(projectId: string): EditorState {
  const [project, setProject] = useState<LoadState<Project>>({ kind: 'loading' });
  const [frame, setFrame] = useState<LoadState<FrameImage>>({ kind: 'loading' });
  const [presetIds, setPresetIds] = useState<PresetId[]>(['instagram-reel', 'youtube']);
  const [cropCenters, setCropCenters] = useState<Partial<Record<PresetId, Point>>>({});
  const [trimState, setTrimState] = useState<Trim | null>(null);
  const [speed, setSpeed] = useState<Speed>(1);
  const [removeSilences, setRemoveSilences] = useState(false);
  const [multicam, setMulticam] = useState(false);
  const [splitLongClips, setSplitLongClips] = useState(true);
  const [envelope, setEnvelope] = useState<LoadState<LoudnessEnvelope> | null>(null);
  const [autoTrim, setAutoTrimState] = useState(true);

  const startAnalysis = (p: Project) => {
    const engine = getVideoEngine();
    if (!p.hasAudio || !engine) return;
    setEnvelope({ kind: 'loading' });
    engine
      .analyzeAudio(p.masterUri, ENVELOPE_WINDOW_MS)
      .then((value) => setEnvelope({ kind: 'ready', value }))
      .catch((e: unknown) => setEnvelope({ kind: 'error', message: message(e) }));
  };

  useEffect(() => {
    let active = true;
    getProject(projectId)
      .then((p) => {
        if (!active) return;
        setProject(p ? { kind: 'ready', value: p } : { kind: 'error', message: 'not found' });
        // Auto-trim is on by default, so the sound is read as soon as the project opens.
        if (p) startAnalysis(p);
      })
      .catch((e: unknown) => active && setProject({ kind: 'error', message: message(e) }));
    return () => {
      active = false;
    };
  }, [projectId]);

  const ready = project.kind === 'ready' ? project.value : null;

  // Preview frame from the middle of the recording.
  useEffect(() => {
    const engine = getVideoEngine();
    if (!ready || !engine) return;
    let active = true;
    const target = new File(framesDir(), `${ready.id}.jpg`);
    engine
      .extractFrame(ready.masterUri, ready.durationMs / 2, PREVIEW_SIZE, target.uri)
      .then((f) => active && setFrame({ kind: 'ready', value: f }))
      .catch((e: unknown) => active && setFrame({ kind: 'error', message: message(e) }));
    return () => {
      active = false;
    };
  }, [ready]);

  // Audio is analysed once; a smart option switched on later reuses the result.
  const analyseAudioOnce = () => {
    if (envelope === null && ready) startAnalysis(ready);
  };

  const autoBounds = useMemo(
    () =>
      autoTrim && ready && envelope?.kind === 'ready'
        ? takeBounds(envelope.value, ready.durationMs)
        : null,
    [autoTrim, ready, envelope],
  );
  // A trim the user dragged wins; otherwise the auto-trim, otherwise everything.
  const trim =
    trimState ??
    (autoBounds && ready ? clampTrim(autoBounds, ready.durationMs) : null) ??
    fullTrim(ready?.durationMs ?? 0);

  const plan = useMemo(() => {
    if (!ready || presetIds.length === 0) return null;
    return planEditorExport({
      source: projectMedia(ready),
      presetIds,
      trim,
      speed,
      cropCenters,
      envelope: envelope?.kind === 'ready' ? envelope.value : null,
      removeSilences,
      multicam,
      splitLongClips,
    });
  }, [
    ready,
    presetIds,
    trim,
    speed,
    cropCenters,
    envelope,
    removeSilences,
    multicam,
    splitLongClips,
  ]);

  return {
    project,
    frame,
    presetIds,
    togglePreset: (id) =>
      setPresetIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])),
    cropCenters,
    setCropCenter: (id, center) => setCropCenters((c) => ({ ...c, [id]: center })),
    trim,
    setTrim: (next) => setTrimState(ready ? clampTrim(next, ready.durationMs) : next),
    autoTrim,
    setAutoTrim: (on) => {
      setAutoTrimState(on);
      // Switching either way drops a dragged trim so the choice is visible at once.
      setTrimState(null);
      if (on) analyseAudioOnce();
    },
    trimIsAuto: trimState === null && autoBounds !== null,
    speed,
    setSpeed,
    removeSilences,
    setRemoveSilences: (on) => {
      setRemoveSilences(on);
      if (on) analyseAudioOnce();
    },
    multicam,
    setMulticam: (on) => {
      setMulticam(on);
      if (on) analyseAudioOnce();
    },
    splitLongClips,
    setSplitLongClips,
    envelope,
    plan,
  };
}
