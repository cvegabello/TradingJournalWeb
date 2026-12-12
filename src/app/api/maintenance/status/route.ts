import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import { ensureBackupSchedulerStarted } from '@/lib/backup-scheduler';
import {
  getBackupConfig,
  getStorageStats,
  listBackupFiles,
} from '@/lib/backup-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    ensureBackupSchedulerStarted();
    const config = getBackupConfig();
    const stats = getStorageStats();
    const backups = listBackupFiles();
    return NextResponse.json({ config, stats, backups });
  } catch (error) {
    return apiErrorResponse(
      error,
      'No se pudo obtener el estado de mantenimiento y backups.'
    );
  }
}
