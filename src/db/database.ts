import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { APP_CONFIG } from '@/config/app';

import { pendingMigrations } from './migrations';

let opening: Promise<SQLiteDatabase> | null = null;

async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (const { version, sql } of pendingMigrations(row?.user_version ?? 0)) {
    await db.withExclusiveTransactionAsync(async (tx) => {
      await tx.execAsync(sql);
      // PRAGMA does not accept bound parameters; version is an integer we control.
      await tx.execAsync(`PRAGMA user_version = ${version}`);
    });
  }
}

/** Opens the app database once and runs pending migrations. */
export function getDatabase(): Promise<SQLiteDatabase> {
  if (!opening) {
    opening = openDatabaseAsync(APP_CONFIG.databaseName).then(async (db) => {
      await migrate(db);
      return db;
    });
    opening.catch(() => {
      // Allow a retry on the next call instead of caching the failure.
      opening = null;
    });
  }
  return opening;
}
