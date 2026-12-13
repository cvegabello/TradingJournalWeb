import { NextResponse } from 'next/server';
import { ZodError, z } from 'zod';

import { DIRECTIONS, ENVIRONMENTS } from '@/db/schema';
import { apiErrorResponse } from '@/lib/api-utils';
import { commitImportedBatches } from '@/lib/import-service';
import { recordIngestLog } from '@/lib/ingest-logs';

const legSchema = z.object({
  tradeNumber: z.string(),
  entryName: z.string(),
  exitName: z.string(),
  qty: z.number().int().positive(),
  entryPrice: z.number(),
  exitPrice: z.number(),
  entryTime: z.string(),
  exitTime: z.string(),
  netPnl: z.number(),
  commission: z.number(),
  bars: z.number().int().min(0),
  mae: z.number(),
  mfe: z.number(),
  externalUid: z.string(),
});

const campaignSchema = z.object({
  externalUid: z.string().min(1),
  accountName: z.string().min(1),
  strategyCode: z.string().min(1),
  instrument: z.string().min(1),
  setupName: z.string().min(1),
  direction: z.enum(DIRECTIONS),
  entryTime: z.string().min(1),
  exitTime: z.string().min(1),
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalQty: z.number().int().positive(),
  grossPnl: z.number(),
  commission: z.number(),
  netPnl: z.number(),
  maeMax: z.number(),
  mfeMax: z.number(),
  legs: z.array(legSchema).min(1),
});

const commitSchema = z.object({
  batches: z
    .array(
      z.object({
        fileName: z.string().trim().max(260).optional().nullable(),
        accountName: z.string().trim().min(1),
        strategyCode: z.string().trim().min(1),
        instrument: z.string().trim().min(1),
        sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        environment: z.enum(ENVIRONMENTS),
        strategyVersionId: z.number().int().positive().optional().nullable(),
        customVersionTag: z.string().trim().max(40).optional().nullable(),
        sessionNotes: z.string().trim().max(600).optional().nullable(),
        campaigns: z.array(campaignSchema),
      })
    )
    .min(1, 'No hay sesiones para confirmar.'),
});

export async function POST(request: Request) {
  let rawText = '';
  let parsedBody: unknown;

  try {
    rawText = await request.text();
    parsedBody = JSON.parse(rawText);
  } catch (parseErr) {
    const msg =
      parseErr instanceof Error ? parseErr.message : 'JSON inválido';
    const description = `JSON mal formado en /api/import/commit: ${msg}`;
    recordIngestLog({
      origin: 'CSV_IMPORT',
      status: 'FAIL',
      strategyVersion: 'Desconocida',
      accountName: 'Desconocida',
      description,
      sourceRef: rawText ? rawText.slice(0, 60) : 'CSV commit vacío',
    });
    return NextResponse.json({ error: description }, { status: 400 });
  }

  let validatedBatches;
  try {
    validatedBatches = commitSchema.parse(parsedBody).batches;
  } catch (zodErr) {
    const details =
      zodErr instanceof ZodError
        ? zodErr.errors
            .map((i) => `${i.path.join('.') || 'campo'}: ${i.message}`)
            .join('; ')
        : 'Datos inválidos';
    const rawFirst =
      parsedBody &&
      typeof parsedBody === 'object' &&
      Array.isArray((parsedBody as { batches?: unknown[] }).batches)
        ? ((parsedBody as { batches: Array<Record<string, unknown>> }).batches[0] ?? null)
        : null;

    recordIngestLog({
      origin: 'CSV_IMPORT',
      status: 'FAIL',
      strategyVersion:
        typeof rawFirst?.strategyCode === 'string'
          ? `${rawFirst.strategyCode} ${typeof rawFirst.customVersionTag === 'string' ? rawFirst.customVersionTag : ''}`.trim()
          : 'Desconocida',
      accountName:
        typeof rawFirst?.accountName === 'string'
          ? rawFirst.accountName
          : 'Desconocida',
      sessionDate:
        typeof rawFirst?.sessionDate === 'string' ? rawFirst.sessionDate : null,
      description: `Validación fallida en importación CSV: ${details}`,
      sourceRef:
        typeof rawFirst?.fileName === 'string' ? rawFirst.fileName : 'CSV_IMPORT',
    });
    return apiErrorResponse(
      zodErr,
      'Error al validar la importación de sesiones y campañas.'
    );
  }

  try {
    const summary = commitImportedBatches(validatedBatches);
    return NextResponse.json({ ok: true, summary }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(
      error,
      'Error al confirmar la importación de sesiones y campañas.'
    );
  }
}
