import { NextResponse } from 'next/server';

import type { TradeDirection } from '@/db/schema';
import { queryAnalyticsDashboard, type AnalyticsFilters } from '@/lib/analytics';
import { apiErrorResponse } from '@/lib/api-utils';
import { maybeAutoPurgeIngestLogs } from '@/lib/ingest-logs';

function optionalInt(raw: string | null): number | undefined {
  if (!raw || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isInteger(n) ? n : undefined;
}

export async function GET(request: Request) {
  try {
    maybeAutoPurgeIngestLogs();
    const { searchParams } = new URL(request.url);
    const directionRaw = searchParams.get('direction');
    const direction: TradeDirection | undefined =
      directionRaw === 'LONG' || directionRaw === 'SHORT'
        ? directionRaw
        : undefined;

    const filters: AnalyticsFilters = {
      dateFrom: searchParams.get('dateFrom') || undefined,
      dateTo: searchParams.get('dateTo') || undefined,
      accountId: optionalInt(searchParams.get('accountId')),
      strategyId: optionalInt(searchParams.get('strategyId')),
      strategyVersionId: optionalInt(searchParams.get('strategyVersionId')),
      instrument: searchParams.get('instrument') || undefined,
      direction,
      setupName: searchParams.get('setupName') || undefined,
      exitName: searchParams.get('exitName') || undefined,
      tag: searchParams.get('tag') || undefined,
      searchText: searchParams.get('searchText') || undefined,
      hourFrom: optionalInt(searchParams.get('hourFrom')),
      hourTo: optionalInt(searchParams.get('hourTo')),
    };

    const data = queryAnalyticsDashboard(filters);
    return NextResponse.json(data);
  } catch (error) {
    return apiErrorResponse(error, 'Error al calcular la analítica del journal.');
  }
}
