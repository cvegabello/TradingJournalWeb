import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import { ingestTelemetryPayload } from '@/lib/telemetry-ingest';

/**
 * Endpoint idempotente Opción C para ingesta automática de telemetría NT8 (C# -> JSON).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = ingestTelemetryPayload(body);

    const statusCode =
      result.status === 'created' || result.status === 'zero_trade_recorded'
        ? 201
        : 200;

    return NextResponse.json({ ok: true, ...result }, { status: statusCode });
  } catch (error) {
    return apiErrorResponse(
      error,
      'Error al procesar el payload de telemetría NT8.'
    );
  }
}
