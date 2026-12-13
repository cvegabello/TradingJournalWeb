import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import JSZip from 'jszip';
import { z } from 'zod';

import {
  closeDbConnection,
  getSqlite,
  resetDbConnection,
  walCheckpoint,
} from '@/db';
import { APP_VERSION } from './app-version';
import {
  ensureDataDirectories,
  getBackupConfigPath,
  getBackupsDir,
  getDataDir,
  getDbPath,
  getMediaDir,
} from './storage';

export interface BackupConfig {
  enabled: boolean;
  dailyTime: string; // Formato HH:mm (24h)
  destinationDir: string; // Vacío => usa <DATA_DIR>/backups
  retentionCount: number; // Últimas N copias a conservar
  logRetentionDays: number; // Días de retención de ingest_logs (default 15)
  lastAutoBackupDate?: string; // Lock diario YYYY-MM-DD
  lastBackupAt?: string;
  lastBackupStatus?: 'ok' | 'error';
  lastBackupMessage?: string;
  lastBackupFile?: string;
}

export interface BackupFileInfo {
  fileName: string;
  source: 'local' | 'custom';
  directory: string;
  sizeBytes: number;
  createdAt: string;
  kind: 'backup' | 'pre-restore';
}

export interface StorageStats {
  dataDir: string;
  dbPath: string;
  dbSizeBytes: number;
  mediaDir: string;
  mediaFilesCount: number;
  mediaSizeBytes: number;
  backupsDir: string;
  resolvedDestinationDir: string;
  accountsCount: number;
  strategiesCount: number;
  sessionsCount: number;
  campaignsCount: number;
}

export const BackupConfigInputSchema = z.object({
  enabled: z.boolean(),
  dailyTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'La hora debe tener formato HH:mm (00:00 - 23:59).'),
  destinationDir: z.string().trim().max(500).default(''),
  retentionCount: z.number().int().min(1).max(100),
  logRetentionDays: z.number().int().min(1).max(365).optional(),
});

const DEFAULT_CONFIG: BackupConfig = {
  enabled: false,
  dailyTime: '20:30',
  destinationDir: '',
  retentionCount: 10,
  logRetentionDays: 15,
};

function formatFileTimestamp(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}_${hh}-${mm}-${ss}`;
}

export function getLocalDateYmd(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Lee la configuración persistente de backups desde <DATA_DIR>/backup-config.json.
 */
export function getBackupConfig(): BackupConfig {
  ensureDataDirectories();
  const configPath = getBackupConfigPath();
  if (!fs.existsSync(configPath)) {
    return { ...DEFAULT_CONFIG };
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<BackupConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      destinationDir:
        typeof parsed.destinationDir === 'string'
          ? parsed.destinationDir
          : '',
      retentionCount:
        typeof parsed.retentionCount === 'number' && parsed.retentionCount >= 1
          ? Math.min(100, Math.round(parsed.retentionCount))
          : DEFAULT_CONFIG.retentionCount,
      logRetentionDays:
        typeof parsed.logRetentionDays === 'number' &&
        parsed.logRetentionDays >= 1
          ? Math.min(365, Math.round(parsed.logRetentionDays))
          : DEFAULT_CONFIG.logRetentionDays,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function writeBackupConfig(config: BackupConfig): void {
  ensureDataDirectories();
  fs.writeFileSync(
    getBackupConfigPath(),
    JSON.stringify(config, null, 2),
    'utf-8'
  );
}

/**
 * Valida que una carpeta destino exista o pueda crearse y tenga permisos de escritura.
 */
export function resolveAndValidateDestinationDir(customDir?: string): string {
  ensureDataDirectories();
  const trimmed = customDir?.trim() ?? '';
  const target = trimmed ? path.resolve(trimmed) : getBackupsDir();

  try {
    if (!fs.existsSync(target)) {
      fs.mkdirSync(target, { recursive: true });
    }
    const stat = fs.statSync(target);
    if (!stat.isDirectory()) {
      throw new Error('La ruta indicada no es una carpeta válida.');
    }
    const probeFile = path.join(target, `.tj-write-probe-${crypto.randomUUID()}.tmp`);
    fs.writeFileSync(probeFile, 'ok', 'utf-8');
    fs.unlinkSync(probeFile);
    return target;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Permiso denegado';
    throw new Error(
      `No se puede escribir en la carpeta de backups (${target}): ${msg}`
    );
  }
}

export function saveBackupConfig(input: unknown): BackupConfig {
  const validated = BackupConfigInputSchema.parse(input);
  if (validated.destinationDir) {
    resolveAndValidateDestinationDir(validated.destinationDir);
  }

  const current = getBackupConfig();
  const next: BackupConfig = {
    ...current,
    enabled: validated.enabled,
    dailyTime: validated.dailyTime,
    destinationDir: validated.destinationDir,
    retentionCount: validated.retentionCount,
    logRetentionDays:
      validated.logRetentionDays ?? current.logRetentionDays ?? 15,
  };
  writeBackupConfig(next);
  return next;
}

function collectFilesRecursive(
  dirPath: string,
  baseDir: string
): Array<{ absPath: string; relPosix: string; sizeBytes: number }> {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const results: Array<{ absPath: string; relPosix: string; sizeBytes: number }> = [];

  for (const entry of entries) {
    const absPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(absPath, baseDir));
    } else if (entry.isFile()) {
      const stat = fs.statSync(absPath);
      const relPosix = path
        .relative(baseDir, absPath)
        .split(path.sep)
        .join('/');
      results.push({ absPath, relPosix, sizeBytes: stat.size });
    }
  }
  return results;
}

export function getStorageStats(): StorageStats {
  ensureDataDirectories();
  const config = getBackupConfig();
  const dbPath = getDbPath();
  const mediaDir = getMediaDir();
  const backupsDir = getBackupsDir();

  const dbSizeBytes = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
  const mediaFiles = collectFilesRecursive(mediaDir, mediaDir);
  const mediaSizeBytes = mediaFiles.reduce((acc, f) => acc + f.sizeBytes, 0);

  let accountsCount = 0;
  let strategiesCount = 0;
  let sessionsCount = 0;
  let campaignsCount = 0;

  try {
    const sqlite = getSqlite();
    accountsCount = Number(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM accounts').get() as { c: number })?.c ?? 0
    );
    strategiesCount = Number(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM strategies').get() as { c: number })?.c ?? 0
    );
    sessionsCount = Number(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM sessions').get() as { c: number })?.c ?? 0
    );
    campaignsCount = Number(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM campaigns').get() as { c: number })?.c ?? 0
    );
  } catch {
    // Si alguna tabla aún no existe en entorno limpio, mantener en 0
  }

  const resolvedDestinationDir = config.destinationDir.trim()
    ? path.resolve(config.destinationDir.trim())
    : backupsDir;

  return {
    dataDir: getDataDir(),
    dbPath,
    dbSizeBytes,
    mediaDir,
    mediaFilesCount: mediaFiles.length,
    mediaSizeBytes,
    backupsDir,
    resolvedDestinationDir,
    accountsCount,
    strategiesCount,
    sessionsCount,
    campaignsCount,
  };
}

/**
 * Ejecuta WAL checkpoint (TRUNCATE) y empaqueta journal.db + media/ en un Buffer .zip.
 */
export async function buildBackupZipBuffer(
  mode: 'manual' | 'auto' | 'pre-restore' = 'manual'
): Promise<{
  buffer: Buffer;
  fileName: string;
  dbSizeBytes: number;
  mediaFilesCount: number;
}> {
  ensureDataDirectories();
  walCheckpoint();

  const dbPath = getDbPath();
  if (!fs.existsSync(dbPath)) {
    throw new Error('No se encontró la base de datos journal.db para respaldar.');
  }

  const zip = new JSZip();
  const dbBytes = fs.readFileSync(dbPath);
  zip.file('journal.db', dbBytes);

  const mediaDir = getMediaDir();
  const mediaFiles = collectFilesRecursive(mediaDir, mediaDir);
  for (const mf of mediaFiles) {
    zip.file(`media/${mf.relPosix}`, fs.readFileSync(mf.absPath));
  }

  const manifest = {
    app: 'TradingJournalWeb',
    appVersion: APP_VERSION,
    mode,
    createdAt: new Date().toISOString(),
    dbSizeBytes: dbBytes.length,
    mediaFilesCount: mediaFiles.length,
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const prefix =
    mode === 'pre-restore'
      ? 'pre-restore'
      : 'trading-journal-backup';
  const fileName = `${prefix}-${formatFileTimestamp()}.zip`;

  return {
    buffer,
    fileName,
    dbSizeBytes: dbBytes.length,
    mediaFilesCount: mediaFiles.length,
  };
}

/**
 * Aplica política de retención eliminando las copias regulares más antiguas
 * por encima de retentionCount (nunca elimina respaldos preventivos pre-restore-*).
 */
export function pruneOldBackups(dirPath: string, retentionCount: number): number {
  if (!fs.existsSync(dirPath)) return 0;
  const files = fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.startsWith('trading-journal-backup-') &&
        entry.name.endsWith('.zip')
    )
    .map((entry) => {
      const fullPath = path.join(dirPath, entry.name);
      const stat = fs.statSync(fullPath);
      return {
        name: entry.name,
        fullPath,
        mtimeMs: stat.mtimeMs,
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  let removed = 0;
  for (let i = retentionCount; i < files.length; i += 1) {
    try {
      fs.unlinkSync(files[i].fullPath);
      removed += 1;
    } catch {
      // Continuar con el siguiente archivo si uno está bloqueado
    }
  }
  return removed;
}

/**
 * Genera y guarda un respaldo .zip en la carpeta destino configurada (o DATA_DIR/backups),
 * aplica retención y actualiza el historial de estado en backup-config.json.
 */
export async function createBackupSnapshot(options?: {
  mode?: 'manual' | 'auto' | 'pre-restore';
  targetDirOverride?: string;
}): Promise<{
  fileName: string;
  filePath: string;
  sizeBytes: number;
  mediaFilesCount: number;
  prunedCount: number;
}> {
  const mode = options?.mode ?? 'manual';
  const config = getBackupConfig();

  const targetDir = options?.targetDirOverride
    ? resolveAndValidateDestinationDir(options.targetDirOverride)
    : mode === 'pre-restore'
      ? getBackupsDir()
      : resolveAndValidateDestinationDir(config.destinationDir);

  try {
    const { buffer, fileName, mediaFilesCount } = await buildBackupZipBuffer(mode);
    const filePath = path.join(targetDir, fileName);
    fs.writeFileSync(filePath, buffer);

    const prunedCount =
      mode === 'pre-restore'
        ? 0
        : pruneOldBackups(targetDir, config.retentionCount);

    if (mode !== 'pre-restore') {
      const updatedConfig: BackupConfig = {
        ...getBackupConfig(),
        lastBackupAt: new Date().toISOString(),
        lastBackupStatus: 'ok',
        lastBackupMessage:
          mode === 'auto'
            ? `Respaldo automático guardado (${mediaFilesCount} imágenes).`
            : `Respaldo manual guardado (${mediaFilesCount} imágenes).`,
        lastBackupFile: fileName,
        ...(mode === 'auto' ? { lastAutoBackupDate: getLocalDateYmd() } : {}),
      };
      writeBackupConfig(updatedConfig);
    }

    return {
      fileName,
      filePath,
      sizeBytes: buffer.length,
      mediaFilesCount,
      prunedCount,
    };
  } catch (err) {
    if (mode !== 'pre-restore') {
      const msg = err instanceof Error ? err.message : 'Error generando backup.';
      writeBackupConfig({
        ...getBackupConfig(),
        lastBackupAt: new Date().toISOString(),
        lastBackupStatus: 'error',
        lastBackupMessage: msg,
        ...(mode === 'auto' ? { lastAutoBackupDate: getLocalDateYmd() } : {}),
      });
    }
    throw err;
  }
}

export function listBackupFiles(): BackupFileInfo[] {
  ensureDataDirectories();
  const config = getBackupConfig();
  const localDir = path.resolve(getBackupsDir());
  const customDir = config.destinationDir.trim()
    ? path.resolve(config.destinationDir.trim())
    : null;

  const dirs: Array<{ dir: string; source: 'local' | 'custom' }> = [
    { dir: localDir, source: 'local' },
  ];
  if (customDir && customDir !== localDir) {
    dirs.push({ dir: customDir, source: 'custom' });
  }

  const list: BackupFileInfo[] = [];
  for (const { dir, source } of dirs) {
    if (!fs.existsSync(dir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.zip')) continue;
      const fullPath = path.join(dir, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        list.push({
          fileName: entry.name,
          source,
          directory: dir,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
          kind: entry.name.startsWith('pre-restore-') ? 'pre-restore' : 'backup',
        });
      } catch {
        // Ignorar si no es legible
      }
    }
  }

  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function resolveBackupDownloadPath(
  fileName: string,
  source: 'local' | 'custom'
): string {
  if (
    !fileName ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('..') ||
    !fileName.endsWith('.zip')
  ) {
    throw new Error('Nombre de archivo de backup inválido.');
  }

  const config = getBackupConfig();
  const baseDir =
    source === 'custom' && config.destinationDir.trim()
      ? path.resolve(config.destinationDir.trim())
      : path.resolve(getBackupsDir());

  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(`${baseDir}${path.sep}`)) {
    throw new Error('Ruta de backup fuera del directorio permitido.');
  }
  if (!fs.existsSync(resolved)) {
    throw new Error('El archivo de backup solicitado no existe.');
  }
  return resolved;
}

/**
 * Restaura de forma segura una copia .zip validando la integridad SQLite antes de tocar datos reales
 * y creando una copia preventiva pre-restore del estado actual.
 */
export async function restoreFromZipBuffer(zipBuffer: Buffer): Promise<{
  preRestoreBackupFile: string;
  mediaFilesRestored: number;
  campaignsCount: number;
  sessionsCount: number;
}> {
  ensureDataDirectories();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer);
  } catch {
    throw new Error('El archivo subido no es un .zip válido o está corrupto.');
  }

  const dbEntry = zip.file('journal.db');
  if (!dbEntry) {
    throw new Error(
      'El archivo .zip no contiene journal.db en su raíz y no corresponde a un backup válido.'
    );
  }

  const candidateDbBuffer = await dbEntry.async('nodebuffer');
  if (candidateDbBuffer.length === 0) {
    throw new Error('El archivo journal.db dentro del backup está vacío.');
  }

  // 1. Validar integridad y esquema de journal.db en archivo temporal antes de tocar la BD viva
  const tmpDbPath = path.join(
    getBackupsDir(),
    `.tmp-validate-${crypto.randomUUID()}.db`
  );
  const tmpMediaStageDir = path.join(
    getDataDir(),
    `.tmp-media-stage-${crypto.randomUUID()}`
  );

  try {
    fs.writeFileSync(tmpDbPath, candidateDbBuffer);
    let checkSqlite: Database.Database | null = null;
    try {
      checkSqlite = new Database(tmpDbPath, { readonly: true });
      const integrityRows = checkSqlite
        .pragma('integrity_check') as Array<{ integrity_check?: string }>;
      const integrityResult = integrityRows[0]?.integrity_check;
      if (integrityResult !== 'ok') {
        throw new Error(
          `Falló la verificación de integridad SQLite (${String(integrityResult)}).`
        );
      }

      const tables = checkSqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>;
      const tableSet = new Set(tables.map((t) => t.name));
      for (const required of [
        'accounts',
        'strategies',
        'strategy_versions',
        'sessions',
        'campaigns',
      ]) {
        if (!tableSet.has(required)) {
          throw new Error(
            `El backup no contiene la tabla obligatoria "${required}".`
          );
        }
      }
    } finally {
      try {
        checkSqlite?.close();
      } catch {
        // Ignorar
      }
    }

    // 2. Extraer media/ del .zip en carpeta staging verificando path traversal
    fs.mkdirSync(tmpMediaStageDir, { recursive: true });
    let mediaFilesRestored = 0;

    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      const posixName = entryName.replace(/\\/g, '/');
      if (!posixName.startsWith('media/')) continue;

      const relSegments = posixName
        .slice('media/'.length)
        .split('/')
        .filter((s) => s.length > 0);
      if (
        relSegments.length === 0 ||
        relSegments.some((s) => s === '.' || s === '..' || s.includes('\0'))
      ) {
        continue;
      }

      const targetFile = path.resolve(tmpMediaStageDir, ...relSegments);
      if (!targetFile.startsWith(`${path.resolve(tmpMediaStageDir)}${path.sep}`)) {
        continue;
      }
      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      const fileData = await entry.async('nodebuffer');
      fs.writeFileSync(targetFile, fileData);
      mediaFilesRestored += 1;
    }

    // 3. Crear backup preventivo automático del estado actual antes de sobrescribir
    const preRestore = await createBackupSnapshot({ mode: 'pre-restore' });

    // 4. Cerrar conexión SQLite actual, limpiar WAL/SHM y reemplazar journal.db
    closeDbConnection();
    const liveDbPath = getDbPath();
    for (const sidecar of [`${liveDbPath}-wal`, `${liveDbPath}-shm`]) {
      if (fs.existsSync(sidecar)) {
        fs.unlinkSync(sidecar);
      }
    }
    fs.copyFileSync(tmpDbPath, liveDbPath);

    // 5. Reemplazar carpeta media/
    const liveMediaDir = getMediaDir();
    if (fs.existsSync(liveMediaDir)) {
      fs.rmSync(liveMediaDir, { recursive: true, force: true });
    }
    fs.mkdirSync(liveMediaDir, { recursive: true });
    if (mediaFilesRestored > 0) {
      fs.cpSync(tmpMediaStageDir, liveMediaDir, { recursive: true, force: true });
    }

    // 6. Reabrir conexión Drizzle/SQLite limpiamente
    resetDbConnection();
    ensureDataDirectories();

    const sqlite = getSqlite();
    const campaignsCount = Number(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM campaigns').get() as { c: number })?.c ?? 0
    );
    const sessionsCount = Number(
      (sqlite.prepare('SELECT COUNT(*) AS c FROM sessions').get() as { c: number })?.c ?? 0
    );

    return {
      preRestoreBackupFile: preRestore.fileName,
      mediaFilesRestored,
      campaignsCount,
      sessionsCount,
    };
  } finally {
    if (fs.existsSync(tmpDbPath)) {
      try {
        fs.unlinkSync(tmpDbPath);
      } catch {
        // Ignorar
      }
    }
    if (fs.existsSync(tmpMediaStageDir)) {
      try {
        fs.rmSync(tmpMediaStageDir, { recursive: true, force: true });
      } catch {
        // Ignorar
      }
    }
  }
}
