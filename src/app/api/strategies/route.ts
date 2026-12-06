import { NextResponse } from 'next/server';
import { z } from 'zod';

import { db } from '@/db';
import { strategies, strategyVersions } from '@/db/schema';
import { apiErrorResponse, normalizeOptionalJsonText } from '@/lib/api-utils';
import {
  listStrategiesWithVersions,
  type StrategyVersionWithCount,
} from '@/lib/catalogs';

const createStrategySchema = z.object({
  codeName: z
    .string()
    .trim()
    .min(1, 'El código exacto de NT8 es obligatorio.')
    .max(100, 'Máximo 100 caracteres.'),
  displayName: z
    .string()
    .trim()
    .min(1, 'El nombre visible es obligatorio.')
    .max(120, 'Máximo 120 caracteres.'),
  description: z.string().trim().max(600).optional().nullable(),
  initialVersionTag: z.string().trim().max(40).optional().nullable(),
  initialParamsJson: z.string().optional().nullable(),
});

export async function GET() {
  try {
    return NextResponse.json({ strategies: listStrategiesWithVersions() });
  } catch (error) {
    return apiErrorResponse(error, 'Error al consultar las estrategias.');
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createStrategySchema.parse(body);
    const normalizedParams = normalizeOptionalJsonText(parsed.initialParamsJson);

    const created = db.transaction((tx) => {
      const strat = tx
        .insert(strategies)
        .values({
          traderId: 'default',
          codeName: parsed.codeName,
          displayName: parsed.displayName,
          description: parsed.description || null,
        })
        .returning()
        .get();

      const versions: StrategyVersionWithCount[] = [];
      if (parsed.initialVersionTag && parsed.initialVersionTag.trim().length > 0) {
        const ver = tx
          .insert(strategyVersions)
          .values({
            strategyId: strat.id,
            versionTag: parsed.initialVersionTag.trim(),
            isActive: true,
            defaultParamsJson: normalizedParams,
            changelog: 'Versión inicial',
          })
          .returning()
          .get();
        versions.push({ ...ver, sessionCount: 0 });
      }

      return { ...strat, versions, sessionCount: 0 };
    });

    return NextResponse.json({ strategy: created }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, 'Error al crear la estrategia.');
  }
}
