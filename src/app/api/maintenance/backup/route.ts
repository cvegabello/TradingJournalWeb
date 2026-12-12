import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import {
  buildBackupZipBuffer,
  createBackupSnapshot,
  getBackupConfig,
  getStorageStats,
  listBackupFiles,
  writeBackupConfig,
} from '@/lib/backup-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      target?: 'download' | 'save';
    };
    const target = body.target ?? 'download';

    if (target === 'download') {
      const { buffer, fileName, mediaFilesCount } =
        await buildBackupZipBuffer('manual');

      const current = getBackupConfig();
      writeBackupConfig({
        ...current,
        lastBackupAt: new Date().toISOString(),
        lastBackupStatus: 'ok',
        lastBackupMessage: `Descarga manual generada (${mediaFilesCount} imágenes).`,
        lastBackupFile: fileName,
      });

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${fileName}"`,
          'Content-Length': String(buffer.length),
          'Cache-Control': 'no-store',
        },
      });
    }

    const result = await createBackupSnapshot({ mode: 'manual' });
    const config = getBackupConfig();
    const stats = getStorageStats();
    const backups = listBackupFiles();

    return NextResponse.json({
      result,
      config,
      stats,
      backups,
    });
  } catch (error) {
    return apiErrorResponse(error, 'Error al generar el backup manual.');
  }
}
