import { NextResponse } from 'next/server';

import { apiErrorResponse } from '@/lib/api-utils';
import { recordIngestLog } from '@/lib/ingest-logs';
import { ingestTelemetryPayload } from '@/lib/telemetry-ingest';

/**
 * Endpoint idempotente Opción C para ingesta automática de telemetría NT8 (C# -> JSON).
 */
export async function POST(request: Request) {
  let rawText = '';
  let body: unknown;

  try {
    rawText = await request.text();
    body = JSON.parse(rawText);
  } catch (parseError) {
    const parseMsg =
      parseError instanceof Error ? parseError.message : 'JSON inválido';
    const description = `JSON mal formado en POST /api/ingest: ${parseMsg}`;
    recordIngestLog({
      origin: 'NT8_HTTP',
      status: 'FAIL',
      strategyVersion: 'Desconocida',
      accountName: 'Desconocida',
      description,
      sourceRef: rawText ? `HTTP body (${rawText.slice(0, 60)})` : 'HTTP body vacío',
    });
    return NextResponse.json({ error: description }, { status: 400 });
  }

  try {
    const result = ingestTelemetryPayload(body, { origin: 'NT8_HTTP' });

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
