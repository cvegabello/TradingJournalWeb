import { NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import { ACCOUNT_TYPES, accounts, sessions } from '@/db/schema';
import { apiErrorResponse, parseNumericId } from '@/lib/api-utils';

const updateAccountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre de la cuenta es obligatorio.')
    .max(80)
    .optional(),
  accountType: z.enum(ACCOUNT_TYPES).optional(),
  initialBalance: z.coerce.number().finite().min(0).optional(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json({ error: 'ID de cuenta inválido.' }, { status: 400 });
    }

    const existing = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!existing) {
      return NextResponse.json({ error: 'Cuenta no encontrada.' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateAccountSchema.parse(body);

    const updated = db
      .update(accounts)
      .set({
        name: parsed.name ?? existing.name,
        accountType: parsed.accountType ?? existing.accountType,
        initialBalance: parsed.initialBalance ?? existing.initialBalance,
        notes: parsed.notes !== undefined ? parsed.notes || null : existing.notes,
      })
      .where(eq(accounts.id, id))
      .returning()
      .get();

    const countRow = db
      .select({ count: sql<number>`count(*)` })
      .from(sessions)
      .where(eq(sessions.accountId, id))
      .get();

    return NextResponse.json({
      account: { ...updated, sessionCount: countRow?.count ?? 0 },
    });
  } catch (error) {
    return apiErrorResponse(error, 'Error al actualizar la cuenta.');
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
      return NextResponse.json({ error: 'ID de cuenta inválido.' }, { status: 400 });
    }

    const linked = db
      .select({ count: sql<number>`count(*)` })
      .from(sessions)
      .where(eq(sessions.accountId, id))
      .get();

    if ((linked?.count ?? 0) > 0) {
      return NextResponse.json(
        {
          error: `No se puede eliminar esta cuenta porque tiene ${linked?.count} sesión(es) registrada(s).`,
        },
        { status: 409 }
      );
    }

    const deleted = db.delete(accounts).where(eq(accounts.id, id)).returning().get();
    if (!deleted) {
      return NextResponse.json({ error: 'Cuenta no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, 'Error al eliminar la cuenta.');
  }
}
