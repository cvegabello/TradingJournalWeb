import { NextResponse } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import {
  accounts,
  campaigns,
  ENVIRONMENTS,
  sessions,
  strategies,
  strategyVersions,
} from '@/db/schema';
import { apiErrorResponse, parseNumericId } from '@/lib/api-utils';

const zeroTradeSchema = z.object({
  accountId: z.coerce.number().int().positive('Selecciona una cuenta.'),
  strategyVersionId: z.coerce
    .number()
    .int()
    .positive('Selecciona una estrategia y versión.'),
  sessionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (YYYY-MM-DD).'),
  instrument: z.string().trim().min(1, 'El instrumento es obligatorio.').max(40),
  environment: z.enum(ENVIRONMENTS),
  notes: z.string().trim().max(600).optional().nullable(),
});

export async function GET() {
  try {
    const rows = db
      .select({
        id: sessions.id,
        sessionDate: sessions.sessionDate,
        instrument: sessions.instrument,
        environment: sessions.environment,
        notes: sessions.notes,
        accountName: accounts.name,
        strategyCode: strategies.codeName,
        versionTag: strategyVersions.versionTag,
      })
      .from(sessions)
      .innerJoin(accounts, eq(sessions.accountId, accounts.id))
      .innerJoin(
        strategyVersions,
        eq(sessions.strategyVersionId, strategyVersions.id)
      )
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(eq(sessions.isZeroTradeDay, true))
      .orderBy(desc(sessions.sessionDate), desc(sessions.id))
      .limit(20)
      .all();

    return NextResponse.json({ sessions: rows });
  } catch (error) {
    return apiErrorResponse(error, 'Error al consultar sesiones $0.00.');
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = zeroTradeSchema.parse(body);

    const existing = db
      .select({
        id: sessions.id,
        isZeroTradeDay: sessions.isZeroTradeDay,
        campaignCount: sql<number>`count(${campaigns.id})`,
      })
      .from(sessions)
      .leftJoin(campaigns, eq(campaigns.sessionId, sessions.id))
      .where(
        and(
          eq(sessions.accountId, parsed.accountId),
          eq(sessions.strategyVersionId, parsed.strategyVersionId),
          eq(sessions.sessionDate, parsed.sessionDate),
          eq(sessions.instrument, parsed.instrument),
          eq(sessions.environment, parsed.environment)
        )
      )
      .groupBy(sessions.id)
      .get();

    if (existing) {
      if (Number(existing.campaignCount) > 0) {
        return NextResponse.json(
          {
            error:
              'Ya existe una sesión con operaciones registradas para esa fecha, cuenta y versión.',
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        {
          error: 'Ese día $0.00 (Sin trades) ya estaba registrado.',
        },
        { status: 409 }
      );
    }

    const created = db
      .insert(sessions)
      .values({
        accountId: parsed.accountId,
        strategyVersionId: parsed.strategyVersionId,
        sessionDate: parsed.sessionDate,
        instrument: parsed.instrument,
        environment: parsed.environment,
        isZeroTradeDay: true,
        notes: parsed.notes || 'Sesión corrida sin ejecuciones ($0.00)',
      })
      .returning()
      .get();

    return NextResponse.json({ session: created }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, 'Error al registrar día $0.00.');
  }
}

export async function DELETE(request: Request) {
  try {
    const url = new URL(request.url);
    const id = parseNumericId(url.searchParams.get('id') || '');
    if (!id) {
      return NextResponse.json({ error: 'ID de sesión inválido.' }, { status: 400 });
    }

    const deleted = db
      .delete(sessions)
      .where(and(eq(sessions.id, id), eq(sessions.isZeroTradeDay, true)))
      .returning()
      .get();

    if (!deleted) {
      return NextResponse.json(
        { error: 'Sesión $0.00 no encontrada.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, 'Error al eliminar la sesión $0.00.');
  }
}
