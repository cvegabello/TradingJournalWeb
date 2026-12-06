import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';

import { db } from '@/db';
import { accounts, strategies, strategyVersions } from '@/db/schema';
import { apiErrorResponse } from '@/lib/api-utils';

/**
 * Carga de forma idempotente cuentas y estrategias base de NinjaTrader 8
 * para evitar empezar con catálogos vacíos cuando el usuario lo solicite.
 */
export async function POST() {
  try {
    const summary = db.transaction((tx) => {
      let createdAccounts = 0;
      let createdStrategies = 0;
      let createdVersions = 0;

      const baseAccounts = [
        {
          name: 'Playback101',
          accountType: 'PLAYBACK' as const,
          initialBalance: 50000,
          notes: 'Cuenta local de Market Replay / Playback NT8',
        },
        {
          name: 'Sim101',
          accountType: 'SIM' as const,
          initialBalance: 50000,
          notes: 'Cuenta de simulación en vivo NT8',
        },
        {
          name: 'Live',
          accountType: 'LIVE' as const,
          initialBalance: 10000,
          notes: 'Cuenta real futuros MES / ES',
        },
      ];

      for (const acc of baseAccounts) {
        const exists = tx
          .select({ id: accounts.id })
          .from(accounts)
          .where(and(eq(accounts.traderId, 'default'), eq(accounts.name, acc.name)))
          .get();

        if (!exists) {
          tx.insert(accounts)
            .values({
              traderId: 'default',
              ...acc,
            })
            .run();
          createdAccounts += 1;
        }
      }

      const baseStrategies = [
        {
          codeName: 'Tick610_CascadaVegaES',
          displayName: 'Cascada Vega ES (610 Ticks)',
          description:
            'Estrategia principal de continuación/retroceso sobre gráfico 610 Ticks (MES/ES).',
          versionTag: 'v9.0',
          defaultParamsJson: JSON.stringify(
            {
              Contracts: 2,
              RatchetEmaMinSlopeThreshold: 0.01,
              RatchetMinSwingDepthPercent: 15.0,
            },
            null,
            2
          ),
          changelog: 'Versión activa base con control Ratchet y BE Global.',
        },
        {
          codeName: 'Tick610_DumboES',
          displayName: 'Dumbo ES (610 Ticks)',
          description:
            'Estrategia multi-target escalonada T1–T4 sobre 610 Ticks (MES/ES).',
          versionTag: 'v5.4',
          defaultParamsJson: JSON.stringify(
            {
              Contracts: 4,
              Targets: ['T1', 'T2', 'T3', 'T4'],
            },
            null,
            2
          ),
          changelog: 'Versión activa base con salidas escalonadas T1..T4.',
        },
      ];

      for (const st of baseStrategies) {
        let strat = tx
          .select()
          .from(strategies)
          .where(
            and(
              eq(strategies.traderId, 'default'),
              eq(strategies.codeName, st.codeName)
            )
          )
          .get();

        if (!strat) {
          strat = tx
            .insert(strategies)
            .values({
              traderId: 'default',
              codeName: st.codeName,
              displayName: st.displayName,
              description: st.description,
            })
            .returning()
            .get();
          createdStrategies += 1;
        }

        const verExists = tx
          .select({ id: strategyVersions.id })
          .from(strategyVersions)
          .where(
            and(
              eq(strategyVersions.strategyId, strat.id),
              eq(strategyVersions.versionTag, st.versionTag)
            )
          )
          .get();

        if (!verExists) {
          const siblingVersions = tx
            .select({ id: strategyVersions.id })
            .from(strategyVersions)
            .where(eq(strategyVersions.strategyId, strat.id))
            .all();

          tx.insert(strategyVersions)
            .values({
              strategyId: strat.id,
              versionTag: st.versionTag,
              isActive: siblingVersions.length === 0,
              defaultParamsJson: st.defaultParamsJson,
              changelog: st.changelog,
            })
            .run();
          createdVersions += 1;
        }
      }

      return { createdAccounts, createdStrategies, createdVersions };
    });

    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return apiErrorResponse(error, 'Error al cargar el catálogo base.');
  }
}
