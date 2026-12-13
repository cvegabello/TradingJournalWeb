import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import { purgeExpiredIngestLogs } from '@/lib/ingest-logs';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      retentionDays?: number;
    };
    const days =
      typeof body.retentionDays === 'number' && body.retentionDays >= 1
        ? body.retentionDays
        : undefined;

    const result = purgeExpiredIngestLogs(days);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return apiErrorResponse(
      error,
      'Error al purgar los logs antiguos de ingesta.'
    );
  }
}
