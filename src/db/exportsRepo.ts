import { getDatabase } from './database';
import { exportToRow, rowToExport, type ExportRow, type QueuedExport } from './exportRow';

export async function upsertExports(jobs: readonly QueuedExport[]): Promise<void> {
  const db = await getDatabase();
  await db.withExclusiveTransactionAsync(async (tx) => {
    for (const job of jobs) {
      const r = exportToRow(job);
      await tx.runAsync(
        `INSERT INTO export_jobs (id, project_id, spec_json, status, progress, output_uri, error_code,
          gallery_asset_id, part, part_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, progress = excluded.progress,
           output_uri = excluded.output_uri, error_code = excluded.error_code,
           gallery_asset_id = excluded.gallery_asset_id, updated_at = excluded.updated_at`,
        r.id,
        r.project_id,
        r.spec_json,
        r.status,
        r.progress,
        r.output_uri,
        r.error_code,
        r.gallery_asset_id,
        r.part,
        r.part_count,
        r.created_at,
        r.updated_at,
      );
    }
  });
}

export async function listExports(): Promise<QueuedExport[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ExportRow>(
    'SELECT * FROM export_jobs ORDER BY created_at DESC, part ASC',
  );
  return rows.map(rowToExport).filter((j): j is QueuedExport => j !== null);
}

export async function deleteExport(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM export_jobs WHERE id = ?', id);
}
