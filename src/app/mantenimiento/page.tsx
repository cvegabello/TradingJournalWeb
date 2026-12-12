import { MaintenanceClient } from '@/components/mantenimiento/MaintenanceClient';
import { ensureBackupSchedulerStarted } from '@/lib/backup-scheduler';
import {
  getBackupConfig,
  getStorageStats,
  listBackupFiles,
} from '@/lib/backup-service';

export const dynamic = 'force-dynamic';

export default function MantenimientoPage() {
  ensureBackupSchedulerStarted();
  const initialData = {
    config: getBackupConfig(),
    stats: getStorageStats(),
    backups: listBackupFiles(),
  };

  return <MaintenanceClient initialData={initialData} />;
}
