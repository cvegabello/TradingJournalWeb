import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import { strategies, strategyVersions } from '@/db/schema';
import { apiErrorResponse, normalizeOptionalJsonText } from '@/lib/api-utils';

const createVersionSchema = z.object({
  strategyId: z.coerce.number().int().positive('Estrategia inválida.'),
  versionTag: z
    .string()
    .trim()
    .min(1, 'El tag de versión es obligatorio (ej. v9.0).')
    .max(40),
  isActive: z.boolean().default(false),
  defaultParamsJson: z.string().optional().nullable(),
  changelog: z.string().trim().max(600).optional().nullable(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createVersionSchema.parse(body);

    const strategy = db
      .select()
      .from(strategies)
      .where(eq(strategies.id, parsed.strategyId))
      .get();
    if (!strategy) {
      return NextResponse.json({ error: 'Estrategia padre no encontrada.' }, { status: 404 });
    }

    const normalizedParams = normalizeOptionalJsonText(parsed.defaultParamsJson);

    const created = db.transaction((tx) => {
      const existingVersions = tx
        .select({ id: strategyVersions.id })
        .from(strategyVersions)
        .where(eq(strategyVersions.strategyId, parsed.strategyId))
        .all();

      // Si es la primera versión o el usuario marca isActive=true, queda como activa por defecto
      const shouldActivate = parsed.isActive || existingVersions.length === 0;

      if (shouldActivate) {
        tx.update(strategyVersions)
          .set({ isActive: false })
          .where(eq(strategyVersions.strategyId, parsed.strategyId))
          .run();
      }

      return tx
        .insert(strategyVersions)
        .values({
          strategyId: parsed.strategyId,
          versionTag: parsed.versionTag,
          isActive: shouldActivate,
          defaultParamsJson: normalizedParams,
          changelog: parsed.changelog || null,
        })
        .returning()
        .get();
    });

    return NextResponse.json(
      { version: { ...created, sessionCount: 0 } },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error, 'Error al crear la versión.');
  }
}
