/**
 * Ordered schema migrations. Entry N upgrades the database from
 * user_version N to N + 1. Never edit a shipped entry; append a new one.
 */
export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY NOT NULL,
    master_uri TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    rotation_degrees INTEGER NOT NULL DEFAULT 0,
    frame_rate REAL NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS export_jobs (
    id TEXT PRIMARY KEY NOT NULL,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    spec_json TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','running','completed','failed','cancelled')),
    progress REAL NOT NULL DEFAULT 0,
    output_uri TEXT,
    error_code TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_export_jobs_status ON export_jobs(status, created_at);
  `,
  // 2: dual-camera recordings and capture details.
  `
  ALTER TABLE projects ADD COLUMN capture_kind TEXT NOT NULL DEFAULT 'single';
  ALTER TABLE projects ADD COLUMN secondary_uri TEXT;
  ALTER TABLE projects ADD COLUMN file_size_bytes INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE projects ADD COLUMN is_hdr INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX IF NOT EXISTS idx_projects_created ON projects(created_at DESC);
  `,
  // 3: audio presence for exports; gallery link and labels for export jobs.
  `
  ALTER TABLE projects ADD COLUMN has_audio INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE export_jobs ADD COLUMN gallery_asset_id TEXT;
  ALTER TABLE export_jobs ADD COLUMN part INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE export_jobs ADD COLUMN part_count INTEGER NOT NULL DEFAULT 1;
  CREATE INDEX IF NOT EXISTS idx_export_jobs_project ON export_jobs(project_id, created_at);
  `,
];

/** Migrations still to run for a database at `currentVersion`. */
export function pendingMigrations(currentVersion: number): { version: number; sql: string }[] {
  const start = Math.max(0, Math.floor(currentVersion));
  return MIGRATIONS.slice(start).map((sql, i) => ({ version: start + i + 1, sql }));
}
