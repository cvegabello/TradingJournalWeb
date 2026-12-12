import fs from 'node:fs';
import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import { resolveBackupDownloadPath } from '@/lib/backup-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const fileName = searchParams.get('file') ?? '';
    const sourceParam = searchParams.get('source');
    const source: 'local' | 'custom' =
      sourceParam === 'custom' ? 'custom' : 'local';

    const fullPath = resolveBackupDownloadPath(fileName, source);
    const buffer = fs.readFileSync(fullPath);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      'No se pudo descargar el archivo de backup solicitado.'
    );
  }
}
