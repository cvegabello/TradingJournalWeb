import {
  createBackupSnapshot,
  getBackupConfig,
  getLocalDateYmd,
} from './backup-service';

const globalForScheduler = globalThis as unknown as {
  __journalBackupTimer?: NodeJS.Timeout;
  __journalBackupRunning?: boolean;
};

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 20 * 60 + 30;
  return h * 60 + m;
}

/**
 * Evalúa si corresponde ejecutar el respaldo diario automático (con lock por fecha).
 */
export async function checkAndRunScheduledBackup(): Promise<void> {
  if (globalForScheduler.__journalBackupRunning) return;

  const config = getBackupConfig();
  if (!config.enabled) return;

  const now = new Date();
  const today = getLocalDateYmd(now);
  if (config.lastAutoBackupDate === today) return;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const targetMinutes = parseTimeToMinutes(config.dailyTime);
  if (nowMinutes < targetMinutes) return;

  globalForScheduler.__journalBackupRunning = true;
  try {
    await createBackupSnapshot({ mode: 'auto' });
  } catch (err) {
    console.error('[BackupScheduler] Error ejecutando respaldo automático:', err);
  } finally {
    globalForScheduler.__journalBackupRunning = false;
  }
}

/**
 * Arranca de forma idempotente el planificador ligero de respaldos diarios (cada 60s).
 */
export function ensureBackupSchedulerStarted(): void {
  if (globalForScheduler.__journalBackupTimer) return;

  // Ejecutar una comprobación inicial poco después del arranque y luego cada 60 segundos
  globalForScheduler.__journalBackupTimer = setInterval(() => {
    void checkAndRunScheduledBackup();
  }, 60_000);

  if (typeof globalForScheduler.__journalBackupTimer.unref === 'function') {
    globalForScheduler.__journalBackupTimer.unref();
  }
}
