import { NextResponse } from 'next/server';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import {
  accounts,
  attachments,
  campaigns,
  sessions,
  strategies,
  strategyVersions,
} from '@/db/schema';
import { apiErrorResponse, parseNumericId } from '@/lib/api-utils';
import { round2 } from '@/lib/nt8-parser';
import {
  deleteSessionsByIds,
  updateSessionMetadata,
} from '@/lib/sessions-service';

const patchSessionSchema = z.object({
  strategyVersionId: z.coerce.number().int().positive().optional(),
  notes: z.string().max(5000).optional().nullable(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json(
        { error: 'ID de sesión inválido.' },
        { status: 400 }
      );
    }

    const row = db
      .select({
        id: sessions.id,
        sessionDate: sessions.sessionDate,
        instrument: sessions.instrument,
        environment: sessions.environment,
        isZeroTradeDay: sessions.isZeroTradeDay,
        notes: sessions.notes,
        createdAt: sessions.createdAt,
        accountName: accounts.name,
        accountType: accounts.accountType,
        strategyCode: strategies.codeName,
        strategyDisplayName: strategies.displayName,
        versionTag: strategyVersions.versionTag,
      })
      .from(sessions)
      .innerJoin(accounts, eq(sessions.accountId, accounts.id))
      .innerJoin(
        strategyVersions,
        eq(sessions.strategyVersionId, strategyVersions.id)
      )
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(eq(sessions.id, id))
      .get();

    if (!row) {
      return NextResponse.json(
        { error: 'Sesión no encontrada.' },
        { status: 404 }
      );
    }

    const campRows = db
      .select({
        id: campaigns.id,
        setupName: campaigns.setupName,
        direction: campaigns.direction,
        entryTime: campaigns.entryTime,
        exitTime: campaigns.exitTime,
        totalQty: campaigns.totalQty,
        netPnl: campaigns.netPnl,
        commission: campaigns.commission,
        maeMax: campaigns.maeMax,
        mfeMax: campaigns.mfeMax,
      })
      .from(campaigns)
      .where(eq(campaigns.sessionId, id))
      .orderBy(asc(campaigns.entryTime), asc(campaigns.id))
      .all();

    const mediaRows = db
      .select()
      .from(attachments)
      .where(eq(attachments.sessionId, id))
      .orderBy(asc(attachments.id))
      .all();

    let netPnl = 0;
    let commission = 0;
    let wins = 0;
    let sumWins = 0;
    let sumLossesAbs = 0;
    let maeMax = 0;
    let mfeMax = 0;

    for (const c of campRows) {
      netPnl += c.netPnl;
      commission += c.commission;
      if (c.netPnl > 0) {
        wins += 1;
        sumWins += c.netPnl;
      } else if (c.netPnl < 0) {
        sumLossesAbs += Math.abs(c.netPnl);
      }
      if (c.maeMax > maeMax) maeMax = c.maeMax;
      if (c.mfeMax > mfeMax) mfeMax = c.mfeMax;
    }

    const count = campRows.length;
    const profitFactorLabel =
      sumWins === 0 && sumLossesAbs === 0
        ? 'N/A'
        : sumLossesAbs === 0
          ? '∞'
          : round2(sumWins / sumLossesAbs).toFixed(2);

    return NextResponse.json({
      session: {
        ...row,
        kpis: {
          campaignCount: count,
          winRate: count > 0 ? round2((wins / count) * 100) : 0,
          profitFactorLabel,
          netPnl: round2(netPnl),
          commission: round2(commission),
          maeMax: round2(maeMax),
          mfeMax: round2(mfeMax),
        },
        campaigns: campRows,
        attachments: mediaRows.map((m) => ({
          ...m,
          url: `/api/media/${m.filePath}`,
        })),
      },
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      'Error al consultar el expediente de la sesión.'
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json(
        { error: 'ID de sesión inválido.' },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = patchSessionSchema.parse(body);
    const session = updateSessionMetadata(id, parsed);
    return NextResponse.json({ ok: true, session });
  } catch (error) {
    return apiErrorResponse(error, 'Error al actualizar la sesión.');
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
      return NextResponse.json(
        { error: 'ID de sesión inválido.' },
        { status: 400 }
      );
    }

    const result = deleteSessionsByIds([id]);
    if (result.deletedSessions === 0) {
      return NextResponse.json(
        { error: 'Sesión no encontrada.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return apiErrorResponse(error, 'Error al eliminar la sesión.');
  }
}
