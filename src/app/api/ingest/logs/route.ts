import { NextResponse } from 'next/server';

import {
  INGEST_LOG_STATUSES,
  SOURCE_ORIGINS,
  type IngestLogStatus,
  type SourceOrigin,
} from '@/db/schema';
import { apiErrorResponse } from '@/lib/api-utils';
import {
  countRecentIngestFailures24h,
  listIngestLogs,
  maybeAutoPurgeIngestLogs,
} from '@/lib/ingest-logs';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const summaryOnly = searchParams.get('summaryOnly') === '1';

    if (summaryOnly) {
      maybeAutoPurgeIngestLogs();
      return NextResponse.json({
        recentFailures24h: countRecentIngestFailures24h(),
      });
    }

    const rawStatus = searchParams.get('status');
    const rawOrigin = searchParams.get('origin');
    const strategy = searchParams.get('strategy') || undefined;
    const account = searchParams.get('account') || undefined;
    const search = searchParams.get('search') || undefined;

    const status =
      rawStatus &&
      (INGEST_LOG_STATUSES as readonly string[]).includes(rawStatus)
        ? (rawStatus as IngestLogStatus)
        : undefined;

    const origin =
      rawOrigin && (SOURCE_ORIGINS as readonly string[]).includes(rawOrigin)
        ? (rawOrigin as SourceOrigin)
        : undefined;

    const data = listIngestLogs({
      status,
      origin,
      strategy,
      account,
      search,
    });

    return NextResponse.json(data);
  } catch (error) {
    return apiErrorResponse(
      error,
      'No se pudieron consultar los logs de ingesta.'
    );
  }
}
