'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FolderOpen,
  HardDriveDownload,
  History,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';

import type {
  BackupConfig,
  BackupFileInfo,
  StorageStats,
} from '@/lib/backup-service';

interface MaintenanceStatusResponse {
  config: BackupConfig;
  stats: StorageStats;
  backups: BackupFileInfo[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatIsoDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function MaintenanceClient({
  initialData,
}: {
  initialData: MaintenanceStatusResponse;
}) {
  const [config, setConfig] = useState<BackupConfig>(initialData.config);
  const [stats, setStats] = useState<StorageStats>(initialData.stats);
  const [backups, setBackups] = useState<BackupFileInfo[]>(
    initialData.backups
  );

  // Estado del formulario de programación automática
  const [enabled, setEnabled] = useState(initialData.config.enabled);
  const [dailyTime, setDailyTime] = useState(initialData.config.dailyTime);
  const [destinationDir, setDestinationDir] = useState(
    initialData.config.destinationDir
  );
  const [retentionCount, setRetentionCount] = useState(
    initialData.config.retentionCount
  );
  const [logRetentionDays, setLogRetentionDays] = useState(
    initialData.config.logRetentionDays ?? 15
  );

  // Estado de restauración desde archivo .zip
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/maintenance/status', { cache: 'no-store' });
      const data = (await res.json()) as MaintenanceStatusResponse & {
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Error cargando estado');
      setConfig(data.config);
      setStats(data.stats);
      setBackups(data.backups);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error consultando estado.',
      });
    }
  }, []);

  useEffect(() => {
    setEnabled(config.enabled);
    setDailyTime(config.dailyTime);
    setDestinationDir(config.destinationDir);
    setRetentionCount(config.retentionCount);
    setLogRetentionDays(config.logRetentionDays ?? 15);
  }, [config]);

  const handleDownloadBackupNow = async () => {
    setBusyAction('download');
    setFeedback(null);
    try {
      const res = await fetch('/api/maintenance/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'download' }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errData.error || 'Error generando el backup.');
      }

      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const fileName = match?.[1] || 'trading-journal-backup.zip';

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      setFeedback({
        type: 'ok',
        text: `Backup descargado correctamente (${fileName}) con WAL consolidado.`,
      });
      await refreshStatus();
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'No se pudo descargar el backup.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSnapshotToDest = async () => {
    setBusyAction('save-snapshot');
    setFeedback(null);
    try {
      const res = await fetch('/api/maintenance/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'save' }),
      });
      const data = (await res.json()) as MaintenanceStatusResponse & {
        result?: {
          fileName: string;
          sizeBytes: number;
          mediaFilesCount: number;
          prunedCount: number;
        };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo guardar el backup.');
      }

      setConfig(data.config);
      setStats(data.stats);
      setBackups(data.backups);

      const prunedNote =
        data.result && data.result.prunedCount > 0
          ? ` Se depuraron ${data.result.prunedCount} copia(s) antigua(s) por retención.`
          : '';
      setFeedback({
        type: 'ok',
        text: `Copia guardada: ${data.result?.fileName ?? ''} (${formatBytes(
          data.result?.sizeBytes ?? 0
        )}).${prunedNote}`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error guardando snapshot.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('save-config');
    setFeedback(null);
    try {
      const res = await fetch('/api/maintenance/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled,
          dailyTime,
          destinationDir,
          retentionCount: Number(retentionCount) || 10,
          logRetentionDays: Number(logRetentionDays) || 15,
        }),
      });
      const data = (await res.json()) as MaintenanceStatusResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo guardar la configuración.');
      }
      setConfig(data.config);
      setStats(data.stats);
      setBackups(data.backups);
      setFeedback({
        type: 'ok',
        text: enabled
          ? `Programación guardada: backup diario a las ${dailyTime} (retención ${retentionCount} copias, logs ${logRetentionDays} días).`
          : `Programación guardada (backup automático desactivado, retención de logs ${logRetentionDays} días).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Error guardando configuración.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreFromUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreFile || !confirmRestore) return;
    setBusyAction('restore-upload');
    setFeedback(null);

    try {
      const formData = new FormData();
      formData.append('file', restoreFile);

      const res = await fetch('/api/maintenance/restore', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as MaintenanceStatusResponse & {
        summary?: {
          preRestoreBackupFile: string;
          mediaFilesRestored: number;
          campaignsCount: number;
          sessionsCount: number;
        };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo restaurar el backup.');
      }

      setConfig(data.config);
      setStats(data.stats);
      setBackups(data.backups);
      setRestoreFile(null);
      setConfirmRestore(false);

      setFeedback({
        type: 'ok',
        text: `Restauración completada: ${data.summary?.sessionsCount ?? 0} sesiones, ${data.summary?.campaignsCount ?? 0} campañas y ${data.summary?.mediaFilesRestored ?? 0} imágenes restauradas. Copia preventiva creada: ${data.summary?.preRestoreBackupFile ?? ''}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Error durante la restauración.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreExisting = async (item: BackupFileInfo) => {
    const ok = window.confirm(
      `¿Restaurar el respaldo "${item.fileName}"?\n\nAntes de aplicar cambios se guardará una copia preventiva automática de tu estado actual.`
    );
    if (!ok) return;

    setBusyAction(`restore-${item.fileName}`);
    setFeedback(null);
    try {
      const res = await fetch('/api/maintenance/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: item.fileName,
          source: item.source,
        }),
      });
      const data = (await res.json()) as MaintenanceStatusResponse & {
        summary?: {
          preRestoreBackupFile: string;
          mediaFilesRestored: number;
          campaignsCount: number;
          sessionsCount: number;
        };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Error restaurando la copia.');
      }
      setConfig(data.config);
      setStats(data.stats);
      setBackups(data.backups);
      setFeedback({
        type: 'ok',
        text: `Copia "${item.fileName}" restaurada (${data.summary?.sessionsCount ?? 0} sesiones, ${data.summary?.campaignsCount ?? 0} campañas, ${data.summary?.mediaFilesRestored ?? 0} imágenes). Respaldo preventivo: ${data.summary?.preRestoreBackupFile ?? ''}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al restaurar copia.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePurgeLogsNow = async () => {
    setBusyAction('purge-logs');
    setFeedback(null);
    try {
      const res = await fetch('/api/ingest/logs/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          retentionDays: Number(logRetentionDays) || 15,
        }),
      });
      const data = (await res.json()) as {
        deletedCount?: number;
        retentionDays?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'No se pudieron purgar los logs.');
      }
      setFeedback({
        type: 'ok',
        text: `Purga de logs ejecutada (> ${data.retentionDays ?? logRetentionDays} días): ${data.deletedCount ?? 0} registro(s) antiguo(s) eliminado(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error purgando logs.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-100">
            <ShieldCheck className="h-6 w-6 text-sky-400" />
            Mantenimiento, Backups y Restauración
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Resguarda tu base de datos SQLite (con consolidación WAL) y toda tu
            galería de capturas en archivos portables{' '}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">
              .zip
            </code>
            .
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshStatus()}
          disabled={busyAction !== null}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:border-sky-500/40 hover:text-white disabled:opacity-50"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Actualizar estado</span>
        </button>
      </header>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Tarjetas de estado actual del almacenamiento */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Base de Datos SQLite</span>
            <Database className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-100">
            {formatBytes(stats.dbSizeBytes)}
          </div>
          <div
            className="mt-1 truncate text-xs text-slate-500"
            title={stats.dbPath}
          >
            {stats.dbPath}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Capturas en media/</span>
            <ImageIcon className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-100">
            {stats.mediaFilesCount}{' '}
            <span className="text-sm font-normal text-slate-400">
              ({formatBytes(stats.mediaSizeBytes)})
            </span>
          </div>
          <div
            className="mt-1 truncate text-xs text-slate-500"
            title={stats.mediaDir}
          >
            {stats.mediaDir}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Registros Activos</span>
            <Archive className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-100">
            {stats.campaignsCount}{' '}
            <span className="text-sm font-normal text-slate-400">camp.</span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {stats.sessionsCount} sesiones · {stats.accountsCount} cuentas ·{' '}
            {stats.strategiesCount} estrategias
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Carpeta Destino Actual</span>
            <FolderOpen className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-2 text-sm font-semibold text-slate-200">
            {config.enabled ? (
              <span className="text-emerald-300">
                Automático activo · {config.dailyTime}
              </span>
            ) : (
              <span className="text-slate-400">Solo respaldo manual</span>
            )}
          </div>
          <div
            className="mt-1.5 truncate text-xs text-slate-500"
            title={stats.resolvedDestinationDir}
          >
            {stats.resolvedDestinationDir}
          </div>
        </div>
      </section>

      {/* Fila principal de acciones: Backup Manual + Backup Automático */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Backup Manual */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0f1624] p-6 space-y-5">
          <div className="space-y-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
              <HardDriveDownload className="h-5 w-5 text-sky-400" />
              Backup Manual en 1 Clic
            </h2>
            <p className="text-sm text-slate-400">
              Antes de empaquetar, el sistema ejecuta{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-sky-300">
                PRAGMA wal_checkpoint(TRUNCATE)
              </code>{' '}
              para garantizar que ninguna operación reciente quede fuera de{' '}
              <code className="text-slate-300">journal.db</code>. Incluye base
              de datos completa y todas tus imágenes de{' '}
              <code className="text-slate-300">media/</code>.
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4 text-sm">
            <div className="flex items-center justify-between text-slate-300">
              <span className="text-slate-400">Último respaldo:</span>
              <span className="font-mono text-xs text-slate-200">
                {formatIsoDateTime(config.lastBackupAt)}
              </span>
            </div>
            {config.lastBackupMessage && (
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span
                  className={`rounded px-2 py-0.5 font-semibold ${
                    config.lastBackupStatus === 'error'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {config.lastBackupStatus === 'error' ? 'Error' : 'OK'}
                </span>
                <span className="text-slate-300">
                  {config.lastBackupMessage}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void handleDownloadBackupNow()}
              disabled={busyAction !== null}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              {busyAction === 'download' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Descargar Backup (.zip)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSaveSnapshotToDest()}
              disabled={busyAction !== null}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-sky-500/40 hover:bg-slate-800 disabled:opacity-50"
            >
              {busyAction === 'save-snapshot' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4 text-emerald-400" />
              )}
              <span>Guardar copia en destino</span>
            </button>
          </div>
        </section>

        {/* 2. Backup Automático Programado */}
        <section className="rounded-xl border border-slate-800 bg-[#0f1624] p-6 space-y-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
              <Clock className="h-5 w-5 text-emerald-400" />
              Backup Automático Programado
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Mientras la aplicación esté en ejecución, realiza una copia diaria
              automática a la hora elegida y conserva solo las últimas{' '}
              <strong>N</strong> copias.
            </p>
          </div>

          <form onSubmit={handleSaveConfig} className="space-y-4">
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-900/50 px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-slate-200">
                  Activar respaldo diario automático
                </div>
                <div className="text-xs text-slate-400">
                  Lock diario anti-duplicados ({config.lastAutoBackupDate || 'sin ejecuciones hoy'})
                </div>
              </div>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-5 w-5 accent-emerald-500"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Hora diaria (24h)
                </label>
                <input
                  type="time"
                  value={dailyTime}
                  onChange={(e) => setDailyTime(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Retención Backups (N copias)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={retentionCount}
                  onChange={(e) =>
                    setRetentionCount(
                      Math.max(1, Math.min(100, Number(e.target.value) || 1))
                    )
                  }
                  required
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Retención Logs Ingesta (días)
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={logRetentionDays}
                  onChange={(e) =>
                    setLogRetentionDays(
                      Math.max(1, Math.min(365, Number(e.target.value) || 15))
                    )
                  }
                  required
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Carpeta destino local / Drive / NAS (opcional)
              </label>
              <input
                type="text"
                value={destinationDir}
                onChange={(e) => setDestinationDir(e.target.value)}
                placeholder={`Vacío = ${stats.backupsDir}`}
                className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-sky-500"
              />
              <p className="mt-1 text-xs text-slate-500">
                Al guardar se verifican permisos de escritura sobre la ruta
                indicada.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {busyAction === 'save-config' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                <span>Guardar Programación</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handlePurgeLogsNow()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-amber-500/40 hover:text-amber-200 disabled:opacity-50"
              >
                {busyAction === 'purge-logs' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4 text-amber-400" />
                )}
                <span>Purgar logs ahora</span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* 3. Restauración Segura desde .zip */}
      <section className="rounded-xl border border-amber-500/25 bg-[#0f1624] p-6 space-y-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
            <UploadCloud className="h-5 w-5 text-amber-400" />
            Restauración Segura desde Archivo .zip
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Sube un archivo <code className="text-slate-200">.zip</code>{' '}
            generado previamente. El sistema valida{' '}
            <code className="text-sky-300">PRAGMA integrity_check</code> y las
            tablas antes de tocar los datos reales, y crea automáticamente un
            respaldo preventivo (
            <code className="text-amber-300">pre-restore-...zip</code>) en{' '}
            <code className="text-slate-300">backups/</code>.
          </p>
        </div>

        <form
          onSubmit={handleRestoreFromUpload}
          className="flex flex-col gap-4 rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-4 lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="space-y-3">
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => {
                setRestoreFile(e.target.files?.[0] ?? null);
              }}
              className="block w-full text-sm text-slate-300 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-800 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-sky-300 hover:file:bg-slate-700"
            />

            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={confirmRestore}
                onChange={(e) => setConfirmRestore(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
              <span>
                Confirmo reemplazar la base de datos y las imágenes actuales
                (se guardará copia preventiva automática).
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={!restoreFile || !confirmRestore || busyAction !== null}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busyAction === 'restore-upload' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RotateCcw className="h-4 w-4" />
            )}
            <span>Restaurar Backup (.zip)</span>
          </button>
        </form>
      </section>

      {/* 4. Historial de Copias en Disco */}
      <section className="rounded-xl border border-slate-800 bg-[#0f1624] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-100">
              <History className="h-5 w-5 text-sky-400" />
              Copias Guardadas en Disco ({backups.length})
            </h2>
            <p className="text-sm text-slate-400">
              Respaldos disponibles en <code>backups/</code> y carpeta destino
              configurada.
            </p>
          </div>
        </div>

        {backups.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 py-8 text-center text-sm text-slate-500">
            Aún no hay copias .zip guardadas en disco. Usa &ldquo;Guardar copia
            en destino&rdquo; para crear tu primer respaldo local.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-[#0d1422] text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Archivo .zip</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Ubicación</th>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Tamaño</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {backups.map((b) => (
                  <tr
                    key={`${b.source}-${b.fileName}`}
                    className="hover:bg-slate-800/35"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-200">
                      {b.fileName}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold ${
                          b.kind === 'pre-restore'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {b.kind === 'pre-restore' ? 'Preventivo' : 'Backup'}
                      </span>
                    </td>
                    <td
                      className="max-w-xs truncate px-4 py-3 text-xs text-slate-400"
                      title={b.directory}
                    >
                      {b.source === 'custom' ? 'Destino externo · ' : 'Local · '}
                      {b.directory}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-slate-300">
                      {formatIsoDateTime(b.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-slate-300">
                      {formatBytes(b.sizeBytes)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <a
                          href={`/api/maintenance/download?file=${encodeURIComponent(
                            b.fileName
                          )}&source=${b.source}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:border-sky-500/40 hover:text-sky-300"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Descargar</span>
                        </a>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleRestoreExisting(b)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-40"
                        >
                          {busyAction === `restore-${b.fileName}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          <span>Restaurar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
