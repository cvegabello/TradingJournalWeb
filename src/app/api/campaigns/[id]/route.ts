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
  tradeLegs,
} from '@/db/schema';
import { apiErrorResponse, parseNumericId } from '@/lib/api-utils';
import { normalizeTag, parseTagsJson } from '@/lib/analytics';

const updateCampaignSchema = z.object({
  traderNotes: z.string().max(5000).optional().nullable(),
  rawLog: z.string().max(100000).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).max(25).optional(),
  telemetry: z.record(z.unknown()).optional().nullable(),
});

function parseJsonSafe<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    const id = parseNumericId(rawId);
    if (!id) {
      return NextResponse.json(
        { error: 'ID de campaña inválido.' },
        { status: 400 }
      );
    }

    const row = db
      .select({
        id: campaigns.id,
        sessionId: campaigns.sessionId,
        externalUid: campaigns.externalUid,
        setupName: campaigns.setupName,
        direction: campaigns.direction,
        entryTime: campaigns.entryTime,
        exitTime: campaigns.exitTime,
        totalQty: campaigns.totalQty,
        grossPnl: campaigns.grossPnl,
        commission: campaigns.commission,
        netPnl: campaigns.netPnl,
        maeMax: campaigns.maeMax,
        mfeMax: campaigns.mfeMax,
        telemetryJson: campaigns.telemetryJson,
        rawLog: campaigns.rawLog,
        tagsJson: campaigns.tagsJson,
        traderNotes: campaigns.traderNotes,
        sessionDate: sessions.sessionDate,
        instrument: sessions.instrument,
        environment: sessions.environment,
        accountName: accounts.name,
        accountType: accounts.accountType,
        strategyCode: strategies.codeName,
        strategyDisplayName: strategies.displayName,
        versionTag: strategyVersions.versionTag,
      })
      .from(campaigns)
      .innerJoin(sessions, eq(campaigns.sessionId, sessions.id))
      .innerJoin(accounts, eq(sessions.accountId, accounts.id))
      .innerJoin(
        strategyVersions,
        eq(sessions.strategyVersionId, strategyVersions.id)
      )
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(eq(campaigns.id, id))
      .get();

    if (!row) {
      return NextResponse.json(
        { error: 'Campaña no encontrada.' },
        { status: 404 }
      );
    }

    const legs = db
      .select()
      .from(tradeLegs)
      .where(eq(tradeLegs.campaignId, id))
      .orderBy(asc(tradeLegs.entryTime), asc(tradeLegs.id))
      .all();

    const mediaRows = db
      .select()
      .from(attachments)
      .where(eq(attachments.campaignId, id))
      .orderBy(asc(attachments.id))
      .all();

    const allTagRows = db
      .select({ tagsJson: campaigns.tagsJson })
      .from(campaigns)
      .all();
    const availableTagsSet = new Set<string>();
    for (const tRow of allTagRows) {
      for (const t of parseTagsJson(tRow.tagsJson)) {
        availableTagsSet.add(t);
      }
    }

    return NextResponse.json({
      campaign: {
        ...row,
        tags: parseTagsJson(row.tagsJson),
        telemetry: parseJsonSafe<Record<string, unknown> | null>(
          row.telemetryJson,
          null
        ),
        legs,
        attachments: mediaRows.map((m) => ({
          ...m,
          url: `/api/media/${m.filePath}`,
        })),
      },
      availableTags: Array.from(availableTagsSet).sort(),
    });
  } catch (error) {
    return apiErrorResponse(
      error,
      'Error al consultar el expediente de la campaña.'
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
        { error: 'ID de campaña inválido.' },
        { status: 400 }
      );
    }

    const existing = db
      .select()
      .from(campaigns)
      .where(eq(campaigns.id, id))
      .get();
    if (!existing) {
      return NextResponse.json(
        { error: 'Campaña no encontrada.' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const parsed = updateCampaignSchema.parse(body);

    const normalizedTags =
      parsed.tags !== undefined
        ? Array.from(
            new Set(parsed.tags.map((t) => normalizeTag(t)).filter(Boolean))
          )
        : undefined;

    const updated = db
      .update(campaigns)
      .set({
        traderNotes:
          parsed.traderNotes !== undefined
            ? parsed.traderNotes || null
            : existing.traderNotes,
        rawLog:
          parsed.rawLog !== undefined
            ? parsed.rawLog || null
            : existing.rawLog,
        tagsJson:
          normalizedTags !== undefined
            ? JSON.stringify(normalizedTags)
            : existing.tagsJson,
        telemetryJson:
          parsed.telemetry !== undefined
            ? parsed.telemetry
              ? JSON.stringify(parsed.telemetry)
              : null
            : existing.telemetryJson,
      })
      .where(eq(campaigns.id, id))
      .returning()
      .get();

    return NextResponse.json({
      ok: true,
      campaign: {
        ...updated,
        tags: parseJsonSafe<string[]>(updated.tagsJson, []),
        telemetry: parseJsonSafe<Record<string, unknown> | null>(
          updated.telemetryJson,
          null
        ),
      },
    });
  } catch (error) {
    return apiErrorResponse(error, 'Error al actualizar la campaña.');
  }
}
