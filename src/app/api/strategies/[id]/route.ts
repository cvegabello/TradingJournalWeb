import { NextResponse } from 'next/server';
import { eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import { sessions, strategies, strategyVersions } from '@/db/schema';
import { apiErrorResponse, parseNumericId } from '@/lib/api-utils';

const updateStrategySchema = z.object({
  codeName: z.string().trim().min(1).max(100).optional(),
  displayName: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(600).optional().nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json({ error: 'ID de estrategia inválido.' }, { status: 400 });
    }

    const existing = db.select().from(strategies).where(eq(strategies.id, id)).get();
    if (!existing) {
      return NextResponse.json({ error: 'Estrategia no encontrada.' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateStrategySchema.parse(body);

    const updated = db
      .update(strategies)
      .set({
        codeName: parsed.codeName ?? existing.codeName,
        displayName: parsed.displayName ?? existing.displayName,
        description:
          parsed.description !== undefined ? parsed.description || null : existing.description,
      })
      .where(eq(strategies.id, id))
      .returning()
      .get();

    return NextResponse.json({ strategy: updated });
  } catch (error) {
    return apiErrorResponse(error, 'Error al actualizar la estrategia.');
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json({ error: 'ID de estrategia inválido.' }, { status: 400 });
    }

    const verIds = db
      .select({ id: strategyVersions.id })
      .from(strategyVersions)
      .where(eq(strategyVersions.strategyId, id))
      .all()
      .map((v) => v.id);

    if (verIds.length > 0) {
      const linked = db
        .select({ count: sql<number>`count(*)` })
        .from(sessions)
        .where(inArray(sessions.strategyVersionId, verIds))
        .get();

      if ((linked?.count ?? 0) > 0) {
        return NextResponse.json(
          {
            error: `No se puede eliminar esta estrategia porque tiene ${linked?.count} sesión(es) registrada(s).`,
          },
          { status: 409 }
        );
      }
    }

    const deleted = db.delete(strategies).where(eq(strategies.id, id)).returning().get();
    if (!deleted) {
      return NextResponse.json({ error: 'Estrategia no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, 'Error al eliminar la estrategia.');
  }
}
