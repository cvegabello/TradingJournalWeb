import { NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import { sessions, strategyVersions } from '@/db/schema';
import {
  apiErrorResponse,
  normalizeOptionalJsonText,
  parseNumericId,
} from '@/lib/api-utils';

const updateVersionSchema = z.object({
  versionTag: z.string().trim().min(1).max(40).optional(),
  isActive: z.boolean().optional(),
  defaultParamsJson: z.string().optional().nullable(),
  changelog: z.string().trim().max(600).optional().nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json({ error: 'ID de versión inválido.' }, { status: 400 });
    }

    const existing = db
      .select()
      .from(strategyVersions)
      .where(eq(strategyVersions.id, id))
      .get();
    if (!existing) {
      return NextResponse.json({ error: 'Versión no encontrada.' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateVersionSchema.parse(body);

    const normalizedParams =
      parsed.defaultParamsJson !== undefined
        ? normalizeOptionalJsonText(parsed.defaultParamsJson)
        : existing.defaultParamsJson;

    const updated = db.transaction((tx) => {
      if (parsed.isActive === true) {
        tx.update(strategyVersions)
          .set({ isActive: false })
          .where(eq(strategyVersions.strategyId, existing.strategyId))
          .run();
      }

      return tx
        .update(strategyVersions)
        .set({
          versionTag: parsed.versionTag ?? existing.versionTag,
          isActive: parsed.isActive ?? existing.isActive,
          defaultParamsJson: normalizedParams,
          changelog:
            parsed.changelog !== undefined
              ? parsed.changelog || null
              : existing.changelog,
        })
        .where(eq(strategyVersions.id, id))
        .returning()
        .get();
    });

    const countRow = db
      .select({ count: sql<number>`count(*)` })
      .from(sessions)
      .where(eq(sessions.strategyVersionId, id))
      .get();

    return NextResponse.json({
      version: { ...updated, sessionCount: countRow?.count ?? 0 },
    });
  } catch (error) {
    return apiErrorResponse(error, 'Error al actualizar la versión.');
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
      return NextResponse.json({ error: 'ID de versión inválido.' }, { status: 400 });
    }

    const linked = db
      .select({ count: sql<number>`count(*)` })
      .from(sessions)
      .where(eq(sessions.strategyVersionId, id))
      .get();

    if ((linked?.count ?? 0) > 0) {
      return NextResponse.json(
        {
          error: `No se puede eliminar esta versión porque tiene ${linked?.count} sesión(es) asociada(s).`,
        },
        { status: 409 }
      );
    }

    const deleted = db
      .delete(strategyVersions)
      .where(eq(strategyVersions.id, id))
      .returning()
      .get();

    if (!deleted) {
      return NextResponse.json({ error: 'Versión no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, 'Error al eliminar la versión.');
  }
}
