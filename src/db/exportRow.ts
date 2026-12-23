/** Mapping between the export_jobs table and the export queue model. Pure, unit-tested. */
import { isFinished, type ExportJob, type ExportJobStatus, type ExportVariantSpec } from '@/core';

export interface QueuedExport extends ExportJob {
  /** Gallery asset id once saved, else null. */
  galleryAssetId: string | null;
  /** 1-based part number when a long clip was split. */
  part: number;
  partCount: number;
}

export interface ExportRow {
  id: string;
  project_id: string;
  spec_json: string;
  status: string;
  progress: number;
  output_uri: string | null;
  error_code: string | null;
  gallery_asset_id: string | null;
  part: number;
  part_count: number;
  created_at: number;
  updated_at: number;
}

const STATUSES: readonly ExportJobStatus[] = [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
];

/** Null when the row is unreadable (corrupt JSON or unknown status); such rows are skipped. */
export function rowToExport(row: ExportRow): QueuedExport | null {
  const status = STATUSES.find((s) => s === row.status);
  if (!status) return null;
  let spec: ExportVariantSpec;
  try {
    spec = JSON.parse(row.spec_json) as ExportVariantSpec;
  } catch {
    return null;
  }
  return {
    id: row.id,
    projectId: row.project_id,
    spec,
    status,
    progress: row.progress,
    outputUri: row.output_uri,
    errorCode: row.error_code,
    galleryAssetId: row.gallery_asset_id,
    part: row.part,
    partCount: row.part_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function exportToRow(job: QueuedExport): ExportRow {
  return {
    id: job.id,
    project_id: job.projectId,
    spec_json: JSON.stringify(job.spec),
    status: job.status,
    progress: job.progress,
    output_uri: job.outputUri,
    error_code: job.errorCode,
    gallery_asset_id: job.galleryAssetId,
    part: job.part,
    part_count: job.partCount,
    created_at: job.createdAt,
    updated_at: job.updatedAt,
  };
}

/**
 * After the app was killed mid-export, a 'running' row has no export behind it.
 * It goes back to the queue so it runs again; finished rows stay as they are.
 */
export function recoverInterrupted(job: QueuedExport, now: number): QueuedExport {
  if (job.status !== 'running') return job;
  return { ...job, status: 'queued', progress: 0, updatedAt: now };
}

/** Order the queue runs in: oldest first, then part order. */
export function nextQueued(jobs: readonly QueuedExport[]): QueuedExport | null {
  let best: QueuedExport | null = null;
  for (const j of jobs) {
    if (j.status !== 'queued') continue;
    if (
      !best ||
      j.createdAt < best.createdAt ||
      (j.createdAt === best.createdAt && j.part < best.part)
    ) {
      best = j;
    }
  }
  return best;
}

export function queueCounts(jobs: readonly QueuedExport[]): { done: number; total: number } {
  const active = jobs.filter((j) => j.status !== 'cancelled');
  return { done: active.filter((j) => isFinished(j.status)).length, total: active.length };
}
