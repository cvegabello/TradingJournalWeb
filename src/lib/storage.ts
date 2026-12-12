import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Resuelve el directorio raíz persistente de datos de forma agnóstica al SO.
 * En Windows local usa ./data por defecto; en Linux/Docker se configura vía DATA_DIR.
 */
export function getDataDir(): string {
  return path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
}

export function getDbPath(): string {
  return path.join(getDataDir(), 'journal.db');
}

export function getMediaDir(): string {
  return path.join(getDataDir(), 'media');
}

export function getInboxDir(): string {
  return path.join(getDataDir(), 'inbox');
}

export function getInboxProcessedDir(): string {
  return path.join(getInboxDir(), 'processed');
}

export function getInboxFailedDir(): string {
  return path.join(getInboxDir(), 'failed');
}

export function getBackupsDir(): string {
  return path.join(getDataDir(), 'backups');
}

export function getBackupConfigPath(): string {
  return path.join(getDataDir(), 'backup-config.json');
}

/**
 * Crea automáticamente la estructura DATA_DIR, media/, inbox/ y backups/ si no existe.
 */
export function ensureDataDirectories(): void {
  const dirs = [
    getDataDir(),
    getMediaDir(),
    getInboxDir(),
    getInboxProcessedDir(),
    getInboxFailedDir(),
    getBackupsDir(),
  ];

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

/**
 * Genera una ruta relativa portable (YYYY-MM/uuid.ext con separador '/')
 * para guardar imágenes dentro de <DATA_DIR>/media/.
 */
export function buildMediaRelativePath(extension: string, date = new Date()): string {
  const cleanExt = extension.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'png';
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const folder = `${year}-${month}`;
  const fileName = `${crypto.randomUUID()}.${cleanExt}`;

  const targetFolder = path.join(getMediaDir(), folder);
  if (!fs.existsSync(targetFolder)) {
    fs.mkdirSync(targetFolder, { recursive: true });
  }

  return `${folder}/${fileName}`;
}

/**
 * Resuelve de forma segura una ruta relativa dentro de MEDIA_DIR.
 * Lanza error si detecta intento de path traversal fuera de MEDIA_DIR.
 */
export function resolveSafeMediaPath(relativeSegments: string | string[]): string {
  const segments = Array.isArray(relativeSegments)
    ? relativeSegments
    : relativeSegments.split(/[\\/]+/);

  const nonEmpty = segments.filter((segment) => segment.length > 0);
  if (
    nonEmpty.length === 0 ||
    nonEmpty.some(
      (segment) =>
        segment === '.' ||
        segment === '..' ||
        segment.includes('..') ||
        segment.includes('\0')
    )
  ) {
    throw new Error('Ruta de archivo multimedia inválida.');
  }

  const mediaRoot = path.resolve(getMediaDir());
  const resolved = path.resolve(mediaRoot, ...nonEmpty);

  if (!resolved.startsWith(`${mediaRoot}${path.sep}`)) {
    throw new Error('Acceso denegado: la ruta está fuera del directorio media.');
  }

  return resolved;
}
