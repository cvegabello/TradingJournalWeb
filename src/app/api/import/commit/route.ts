import { NextResponse } from 'next/server';
import { z } from 'zod';

import { DIRECTIONS, ENVIRONMENTS } from '@/db/schema';
import { apiErrorResponse } from '@/lib/api-utils';
import { commitImportedBatches } from '@/lib/import-service';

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
  try {
    const body = await request.json();
    const parsed = commitSchema.parse(body);

    const summary = commitImportedBatches(parsed.batches);
    return NextResponse.json({ ok: true, summary }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(
      error,
      'Error al confirmar la importación de sesiones y campañas.'
    );
  }
}
