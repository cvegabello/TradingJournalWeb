import { MaintenanceClient } from '@/components/mantenimiento/MaintenanceClient';
import { ensureBackupSchedulerStarted } from '@/lib/backup-scheduler';
import {
  getBackupConfig,
  getStorageStats,
  listBackupFiles,
} from '@/lib/backup-service';
import { maybeAutoPurgeIngestLogs } from '@/lib/ingest-logs';

export const dynamic = 'force-dynamic';

export default function MantenimientoPage() {
  ensureBackupSchedulerStarted();
  maybeAutoPurgeIngestLogs();

  const initialData = {
    config: getBackupConfig(),
    stats: getStorageStats(),
    backups: listBackupFiles(),
  };

  return <MaintenanceClient initialData={initialData} />;
}
