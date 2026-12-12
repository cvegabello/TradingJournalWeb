import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import { ensureBackupSchedulerStarted } from '@/lib/backup-scheduler';
import {
  getStorageStats,
  listBackupFiles,
  saveBackupConfig,
} from '@/lib/backup-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PUT(request: Request) {
  try {
    ensureBackupSchedulerStarted();
    const body = await request.json();
    const config = saveBackupConfig(body);
    const stats = getStorageStats();
    const backups = listBackupFiles();
    return NextResponse.json({ config, stats, backups });
  } catch (error) {
    return apiErrorResponse(
      error,
      'No se pudo guardar la configuración de respaldos automáticos.'
    );
  }
}
