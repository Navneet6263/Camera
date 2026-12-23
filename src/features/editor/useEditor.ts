import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useMemo, useState } from 'react';

import {
  clampTrim,
  ENVELOPE_WINDOW_MS,
  fullTrim,
  planEditorExport,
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

  useEffect(() => {
    let active = true;
    getProject(projectId)
      .then((p) => {
        if (!active) return;
        setProject(p ? { kind: 'ready', value: p } : { kind: 'error', message: 'not found' });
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

  // Audio is analysed once, when silence removal or multi-cam is first switched on.
  const analyseAudioOnce = () => {
    const engine = getVideoEngine();
    if (envelope !== null || !ready?.hasAudio || !engine) return;
    setEnvelope({ kind: 'loading' });
    engine
      .analyzeAudio(ready.masterUri, ENVELOPE_WINDOW_MS)
      .then((value) => setEnvelope({ kind: 'ready', value }))
      .catch((e: unknown) => setEnvelope({ kind: 'error', message: message(e) }));
  };

  const trim = trimState ?? fullTrim(ready?.durationMs ?? 0);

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
