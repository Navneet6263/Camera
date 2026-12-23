import { getDatabase } from './database';
import { rowToProject, type Project, type ProjectRow } from './projectRow';

export async function insertProject(p: Project): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO projects (id, master_uri, secondary_uri, capture_kind, duration_ms, width, height,
      rotation_degrees, frame_rate, file_size_bytes, is_hdr, has_audio, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    p.id,
    p.masterUri,
    p.secondaryUri,
    p.captureKind,
    p.durationMs,
    p.width,
    p.height,
    p.rotationDegrees,
    p.frameRate,
    p.fileSizeBytes,
    p.isHdr ? 1 : 0,
    p.hasAudio ? 1 : 0,
    p.createdAt,
    p.updatedAt,
  );
}

export async function listProjects(): Promise<Project[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ProjectRow>('SELECT * FROM projects ORDER BY created_at DESC');
  return rows.map(rowToProject);
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ProjectRow>('SELECT * FROM projects WHERE id = ?', id);
  return row ? rowToProject(row) : null;
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM projects WHERE id = ?', id);
}
