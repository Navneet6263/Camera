/**
 * The export queue: runs planned variants one after another through the native
 * engine, saves each result to the gallery and keeps the database in step.
 * State for the UI lives in a Zustand store; the runner is a single loop.
 */
import { uuid } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import { PermissionsAndroid, Platform } from 'react-native';
import { create } from 'zustand';

import {
  buildNativeJob,
  estimateFileSizeBytes,
  segmentsOutputMs,
  exportSegments,
  transition,
  type EncoderCapabilities,
  type PlannedVariant,
} from '@/core';
import { nextQueued, queueCounts, recoverInterrupted, type QueuedExport } from '@/db/exportRow';
import { deleteExport, listExports, upsertExports } from '@/db/exportsRepo';
import { projectMedia } from '@/db/projectRow';
import { getProject } from '@/db/projectsRepo';
import i18n from '@/i18n';
import { getVideoEngine } from '@/services/videoEngine';
import { useSettingsStore } from '@/store/settingsStore';

import { saveToGallery } from './gallery';

/** Why the queue stopped on its own; the user resumes it. */
export type PauseReason = 'thermal' | 'storage' | 'engine' | null;

interface ExportState {
  jobs: QueuedExport[];
  running: boolean;
  paused: PauseReason;
  loaded: boolean;
}

export const useExportStore = create<ExportState>()(() => ({
  jobs: [],
  running: false,
  paused: null,
  loaded: false,
}));

/** Space kept free after an export so the phone keeps working. */
const STORAGE_MARGIN_BYTES = 300 * 1024 * 1024;

let caps: EncoderCapabilities | null = null;
let loop: Promise<void> | null = null;

function setJob(job: QueuedExport): void {
  useExportStore.setState((s) => ({ jobs: s.jobs.map((j) => (j.id === job.id ? job : j)) }));
}

async function save(job: QueuedExport): Promise<QueuedExport> {
  setJob(job);
  await upsertExports([job]);
  return job;
}

function exportsDir(): Directory {
  const dir = new Directory(Paths.document, 'exports');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Loads jobs from the database once; jobs cut off by an app kill are queued again. */
export async function loadExports(): Promise<void> {
  if (useExportStore.getState().loaded) return;
  const now = Date.now();
  const stored = await listExports();
  const recovered = stored.map((j) => recoverInterrupted(j, now));
  const changed = recovered.filter((j, i) => j !== stored[i]);
  if (changed.length > 0) await upsertExports(changed);
  useExportStore.setState({ jobs: recovered, loaded: true });
}

export async function enqueue(
  projectId: string,
  variants: readonly PlannedVariant[],
): Promise<void> {
  await loadExports();
  const now = Date.now();
  const jobs: QueuedExport[] = variants.map((v) => ({
    id: uuid.v4(),
    projectId,
    spec: v.spec,
    status: 'queued',
    progress: 0,
    outputUri: null,
    errorCode: null,
    galleryAssetId: null,
    part: v.part,
    partCount: v.partCount,
    createdAt: now,
    updatedAt: now,
  }));
  await upsertExports(jobs);
  useExportStore.setState((s) => ({ jobs: [...jobs, ...s.jobs] }));
  startQueue();
}

async function askNotificationPermission(): Promise<void> {
  if (Platform.OS !== 'android' || Platform.Version < 33) return;
  // Without it the export still runs; only the progress notification is hidden.
  await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS').catch(() => undefined);
}

export function startQueue(): void {
  useExportStore.setState({ paused: null });
  loop ??= runLoop().finally(() => {
    loop = null;
  });
}

async function updateNotification(): Promise<void> {
  const engine = getVideoEngine();
  const { done, total } = queueCounts(useExportStore.getState().jobs);
  await engine
    ?.startExportService(
      i18n.t('export.notificationTitle'),
      i18n.t('export.notificationText', { done, total }),
    )
    .catch(() => undefined);
}

async function runLoop(): Promise<void> {
  const engine = getVideoEngine();
  if (!engine) {
    useExportStore.setState({ paused: 'engine' });
    return;
  }
  await askNotificationPermission();
  useExportStore.setState({ running: true });
  const progressSub = engine.addListener('onExportProgress', (e) => {
    const job = useExportStore.getState().jobs.find((j) => j.id === e.jobId);
    if (job && job.status === 'running') setJob({ ...job, progress: e.progress });
  });
  try {
    caps ??= await engine.getEncoderCapabilities();
    for (;;) {
      const next = nextQueued(useExportStore.getState().jobs);
      if (!next) break;
      if (engine.getThermalState() === 'critical') {
        useExportStore.setState({ paused: 'thermal' });
        break;
      }
      await updateNotification();
      const stop = await runOne(next, caps);
      if (stop) {
        useExportStore.setState({ paused: stop });
        break;
      }
    }
  } finally {
    progressSub.remove();
    await engine.stopExportService().catch(() => undefined);
    useExportStore.setState({ running: false });
  }
}

/** Runs one job; returns a pause reason when the queue must stop before the next. */
async function runOne(job: QueuedExport, encoderCaps: EncoderCapabilities): Promise<PauseReason> {
  const engine = getVideoEngine();
  const project = await getProject(job.projectId);
  if (!engine || !project) {
    await save({ ...job, ...transition(job, 'cancelled', Date.now()) });
    return null;
  }
  const output = new File(exportsDir(), `${job.id}.mp4`);
  const built = buildNativeJob({
    jobId: job.id,
    outputUri: output.uri,
    source: projectMedia(project),
    spec: job.spec,
    caps: encoderCaps,
    preferHevc: useSettingsStore.getState().preferHevc,
  });
  if (!built.ok) {
    await save({
      ...job,
      ...transition(job, 'failed', Date.now(), { errorCode: built.issues[0] ?? 'source.invalid' }),
    });
    return null;
  }

  const durationMs = segmentsOutputMs(exportSegments(job.spec), job.spec.speed);
  const needed = estimateFileSizeBytes(
    durationMs,
    built.job.output.videoBitrate,
    built.job.output.audioBitrate,
  );
  if (Paths.availableDiskSpace < needed + STORAGE_MARGIN_BYTES) return 'storage';

  let current = await save({ ...job, ...transition(job, 'running', Date.now(), { progress: 0 }) });
  try {
    const result = await engine.exportVariant(built.job);
    let assetId: string | null = null;
    try {
      assetId = await saveToGallery(result.outputUri);
    } catch (e) {
      // The export is kept in app storage and can still be shared.
      console.warn('Gallery save failed', e);
    }
    const latest = useExportStore.getState().jobs.find((j) => j.id === job.id) ?? current;
    current = {
      ...latest,
      ...transition(latest, 'completed', Date.now(), { outputUri: result.outputUri }),
    };
    await save({ ...current, galleryAssetId: assetId });
  } catch (e) {
    const code = (e as { code?: string }).code ?? 'ERR_EXPORT_FAILED';
    const latest = useExportStore.getState().jobs.find((j) => j.id === job.id) ?? current;
    if (code === 'ERR_EXPORT_CANCELLED') {
      if (latest.status === 'running')
        await save({ ...latest, ...transition(latest, 'cancelled', Date.now()) });
    } else {
      await save({ ...latest, ...transition(latest, 'failed', Date.now(), { errorCode: code }) });
    }
  }
  return null;
}

export async function cancelExport(id: string): Promise<void> {
  const job = useExportStore.getState().jobs.find((j) => j.id === id);
  if (!job) return;
  if (job.status === 'running') {
    await save({ ...job, ...transition(job, 'cancelled', Date.now()) });
    await getVideoEngine()?.cancel(id);
  } else if (job.status === 'queued') {
    await save({ ...job, ...transition(job, 'cancelled', Date.now()) });
  }
}

export async function retryExport(id: string): Promise<void> {
  const job = useExportStore.getState().jobs.find((j) => j.id === id);
  if (!job || (job.status !== 'failed' && job.status !== 'cancelled')) return;
  await save({ ...job, ...transition(job, 'queued', Date.now()) });
  startQueue();
}

/** Removes a finished job and its file in app storage (the gallery copy stays). */
export async function removeExport(id: string): Promise<void> {
  const job = useExportStore.getState().jobs.find((j) => j.id === id);
  if (!job || job.status === 'running') return;
  if (job.outputUri) {
    try {
      const file = new File(job.outputUri);
      if (file.exists) file.delete();
    } catch (e) {
      console.warn('Export file not deleted', e);
    }
  }
  await deleteExport(id);
  useExportStore.setState((s) => ({ jobs: s.jobs.filter((j) => j.id !== id) }));
}
