import { MIGRATIONS, pendingMigrations } from '../migrations';

describe('pendingMigrations', () => {
  it('runs everything on a new database', () => {
    const pending = pendingMigrations(0);
    expect(pending).toHaveLength(MIGRATIONS.length);
    expect(pending[0]?.version).toBe(1);
  });

  it('runs nothing on an up-to-date database', () => {
    expect(pendingMigrations(MIGRATIONS.length)).toEqual([]);
  });

  it('treats a negative or fractional version safely', () => {
    expect(pendingMigrations(-3)).toHaveLength(MIGRATIONS.length);
    expect(pendingMigrations(0.9)).toHaveLength(MIGRATIONS.length);
  });

  it('creates the tables the app needs', () => {
    const all = MIGRATIONS.join('\n');
    for (const table of ['settings', 'projects', 'export_jobs']) {
      expect(all).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
  });
});
