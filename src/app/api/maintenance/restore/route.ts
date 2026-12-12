import fs from 'node:fs';
import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import {
  getBackupConfig,
  getStorageStats,
  listBackupFiles,
  resolveBackupDownloadPath,
  restoreFromZipBuffer,
} from '@/lib/backup-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') || '';
    let zipBuffer: Buffer;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: 'Debes adjuntar un archivo .zip de respaldo.' },
          { status: 400 }
        );
      }
      if (!file.name.toLowerCase().endsWith('.zip')) {
        return NextResponse.json(
          { error: 'El archivo seleccionado debe tener extensión .zip.' },
          { status: 400 }
        );
      }
      const arrayBuf = await file.arrayBuffer();
      zipBuffer = Buffer.from(arrayBuf);
    } else {
      const body = (await request.json().catch(() => ({}))) as {
        fileName?: string;
        source?: 'local' | 'custom';
      };
      if (!body.fileName) {
        return NextResponse.json(
          { error: 'Debes indicar el archivo de backup a restaurar.' },
          { status: 400 }
        );
      }
      const source: 'local' | 'custom' =
        body.source === 'custom' ? 'custom' : 'local';
      const resolvedPath = resolveBackupDownloadPath(body.fileName, source);
      zipBuffer = fs.readFileSync(resolvedPath);
    }

    const summary = await restoreFromZipBuffer(zipBuffer);
    const config = getBackupConfig();
    const stats = getStorageStats();
    const backups = listBackupFiles();

    return NextResponse.json({
      summary,
      config,
      stats,
      backups,
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      'No se pudo restaurar el backup seleccionado.'
    );
  }
}
