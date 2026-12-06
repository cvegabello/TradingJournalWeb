import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import {
  listPendingInboxFiles,
  processInboxDirectory,
} from '@/lib/telemetry-ingest';

export async function GET() {
  try {
    const pendingFiles = listPendingInboxFiles();
    return NextResponse.json({ pendingFiles });
  } catch (error) {
    return apiErrorResponse(error, 'Error al consultar la carpeta inbox/.');
  }
}

export async function POST() {
  try {
    const summary = processInboxDirectory();
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return apiErrorResponse(error, 'Error al procesar archivos de inbox/.');
  }
}
