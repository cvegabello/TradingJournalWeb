import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';

import * as schema from './schema';
import { ensureDataDirectories, getDbPath } from '@/lib/storage';

type JournalDb = BetterSQLite3Database<typeof schema>;

const globalForDb = globalThis as unknown as {
  __journalSqlite?: Database.Database;
  __journalDb?: JournalDb;
};

function createConnection(): { sqlite: Database.Database; db: JournalDb } {
  ensureDataDirectories();
  const dbPath = getDbPath();
  const sqlite = new Database(dbPath);

  // Configuración recomendada para SQLite local: concurrencia WAL e integridad referencial
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}

export function getSqlite(): Database.Database {
  if (!globalForDb.__journalSqlite || !globalForDb.__journalDb) {
    const conn = createConnection();
    globalForDb.__journalSqlite = conn.sqlite;
    globalForDb.__journalDb = conn.db;
  }
  return globalForDb.__journalSqlite;
}

export function getDb(): JournalDb {
  if (!globalForDb.__journalDb || !globalForDb.__journalSqlite) {
    const conn = createConnection();
    globalForDb.__journalSqlite = conn.sqlite;
    globalForDb.__journalDb = conn.db;
  }
  return globalForDb.__journalDb;
}

export const db = getDb();
