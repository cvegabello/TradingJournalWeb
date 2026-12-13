import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';

import * as schema from './schema';
import { ensureDataDirectories, getDbPath } from '@/lib/storage';

type JournalDb = BetterSQLite3Database<typeof schema>;

const globalForDb = globalThis as unknown as {
  __journalSqlite?: Database.Database;
  __journalDb?: JournalDb;
};

function ensureSchemaCompatibility(sqlite: Database.Database): void {
  const tables = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all() as Array<{ name: string }>;
  const tableSet = new Set(tables.map((t) => t.name));

  if (tableSet.has('sessions')) {
    const cols = sqlite
      .prepare('PRAGMA table_info(sessions)')
      .all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c) => c.name));

    if (!colNames.has('run_id')) {
      sqlite.exec('ALTER TABLE sessions ADD COLUMN run_id TEXT;');
    }
    if (!colNames.has('is_sealed')) {
      sqlite.exec(
        'ALTER TABLE sessions ADD COLUMN is_sealed INTEGER NOT NULL DEFAULT 0;'
      );
    }
    if (!colNames.has('source_origin')) {
      sqlite.exec('ALTER TABLE sessions ADD COLUMN source_origin TEXT;');
    }
  }

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS ingest_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      loaded_at TEXT NOT NULL,
      trade_time TEXT NOT NULL,
      session_date TEXT,
      strategy_version TEXT NOT NULL,
      account_name TEXT NOT NULL,
      origin TEXT NOT NULL,
      status TEXT NOT NULL,
      description TEXT NOT NULL,
      source_ref TEXT,
      summary_text TEXT
    );
    CREATE INDEX IF NOT EXISTS ingest_logs_loaded_at_idx ON ingest_logs(loaded_at);
  `);
}

function createConnection(): { sqlite: Database.Database; db: JournalDb } {
  ensureDataDirectories();
  const dbPath = getDbPath();
  const sqlite = new Database(dbPath);

  // Configuración recomendada para SQLite local: concurrencia WAL e integridad referencial
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  ensureSchemaCompatibility(sqlite);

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

/**
 * Consolida los cambios pendientes del archivo WAL dentro de journal.db.
 */
export function walCheckpoint(): void {
  const sqlite = getSqlite();
  sqlite.pragma('wal_checkpoint(TRUNCATE)');
}

/**
 * Cierra limpiamente la conexión SQLite actual (requerido antes de restaurar un backup).
 */
export function closeDbConnection(): void {
  const sqlite = globalForDb.__journalSqlite;
  if (sqlite) {
    try {
      sqlite.pragma('wal_checkpoint(TRUNCATE)');
    } catch {
      // Ignorar si ya estaba cerrado o en lectura
    }
    try {
      sqlite.close();
    } catch {
      // Ignorar si ya estaba cerrado
    }
  }
  globalForDb.__journalSqlite = undefined;
  globalForDb.__journalDb = undefined;
}

/**
 * Reabre la conexión SQLite/Drizzle después de una restauración.
 */
export function resetDbConnection(): JournalDb {
  closeDbConnection();
  return getDb();
}

/**
 * Proxy dinámico sobre getDb() para que todos los módulos que importan `{ db }`
 * usen siempre la conexión activa incluso tras una restauración de backup.
 */
export const db: JournalDb = new Proxy({} as JournalDb, {
  get(_target, prop) {
    const currentDb = getDb();
    const value = Reflect.get(currentDb, prop, currentDb);
    return typeof value === 'function' ? value.bind(currentDb) : value;
  },
});
