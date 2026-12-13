import fs from 'node:fs';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  accounts,
  attachments,
  campaigns,
  sessions,
  strategies,
  strategyVersions,
  tradeLegs,
  type AccountType,
  type SourceOrigin,
  type TradingEnvironment,
} from '@/db/schema';
import { round2 } from './nt8-parser';
import { resolveSafeMediaPath } from './storage';

export interface LoadedSessionSummary {
  id: number;
  sessionDate: string;
  createdAt: string;
  instrument: string;
  environment: TradingEnvironment;
  isZeroTradeDay: boolean;
  isSealed: boolean;
  sourceOrigin: SourceOrigin | null;
  runId: string | null;
  notes: string | null;
  accountId: number;
  accountName: string;
  accountType: AccountType;
  strategyId: number;
  strategyCode: string;
  strategyDisplayName: string;
  strategyVersionId: number;
  versionTag: string;
  campaignCount: number;
  legCount: number;
  netPnl: number;
  attachmentCount: number;
}

export function listLoadedSessions(): LoadedSessionSummary[] {
  const rows = db
    .select({
      id: sessions.id,
      sessionDate: sessions.sessionDate,
      createdAt: sessions.createdAt,
      instrument: sessions.instrument,
      environment: sessions.environment,
      isZeroTradeDay: sessions.isZeroTradeDay,
      isSealed: sessions.isSealed,
      sourceOrigin: sessions.sourceOrigin,
      runId: sessions.runId,
      notes: sessions.notes,
      accountId: accounts.id,
      accountName: accounts.name,
      accountType: accounts.accountType,
      strategyId: strategies.id,
      strategyCode: strategies.codeName,
      strategyDisplayName: strategies.displayName,
      strategyVersionId: strategyVersions.id,
      versionTag: strategyVersions.versionTag,
      campaignCount: sql<number>`count(distinct ${campaigns.id})`,
      netPnl: sql<number>`coalesce(sum(${campaigns.netPnl}), 0)`,
    })
    .from(sessions)
    .innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .innerJoin(
      strategyVersions,
      eq(sessions.strategyVersionId, strategyVersions.id)
    )
    .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
    .leftJoin(campaigns, eq(campaigns.sessionId, sessions.id))
    .groupBy(sessions.id)
    .orderBy(desc(sessions.createdAt), desc(sessions.id))
    .all();

  if (rows.length === 0) return [];

  const sessionIds = rows.map((r) => r.id);

  // Contar patas y adjuntos por sesión sin multiplicar filas en el JOIN principal
  const legRows = db
    .select({
      sessionId: campaigns.sessionId,
      legCount: sql<number>`count(${tradeLegs.id})`,
    })
    .from(tradeLegs)
    .innerJoin(campaigns, eq(tradeLegs.campaignId, campaigns.id))
    .where(inArray(campaigns.sessionId, sessionIds))
    .groupBy(campaigns.sessionId)
    .all();

  const legMap = new Map(legRows.map((r) => [r.sessionId, Number(r.legCount)]));

  const campAttRows = db
    .select({
      sessionId: campaigns.sessionId,
      attCount: sql<number>`count(${attachments.id})`,
    })
    .from(attachments)
    .innerJoin(campaigns, eq(attachments.campaignId, campaigns.id))
    .where(inArray(campaigns.sessionId, sessionIds))
    .groupBy(campaigns.sessionId)
    .all();

  const sessAttRows = db
    .select({
      sessionId: attachments.sessionId,
      attCount: sql<number>`count(${attachments.id})`,
    })
    .from(attachments)
    .where(inArray(attachments.sessionId, sessionIds))
    .groupBy(attachments.sessionId)
    .all();

  const attMap = new Map<number, number>();
  for (const r of campAttRows) {
    attMap.set(r.sessionId, (attMap.get(r.sessionId) ?? 0) + Number(r.attCount));
  }
  for (const r of sessAttRows) {
    if (r.sessionId) {
      attMap.set(
        r.sessionId,
        (attMap.get(r.sessionId) ?? 0) + Number(r.attCount)
      );
    }
  }

  return rows.map((r) => ({
    ...r,
    campaignCount: Number(r.campaignCount ?? 0),
    legCount: legMap.get(r.id) ?? 0,
    netPnl: round2(Number(r.netPnl ?? 0)),
    attachmentCount: attMap.get(r.id) ?? 0,
  }));
}

export interface DeleteSessionsResult {
  deletedSessions: number;
  deletedCampaigns: number;
  deletedMediaFiles: number;
}

/**
 * Elimina una o varias sesiones dentro de una transacción SQLite (cascada a
 * campañas, patas y adjuntos) y limpia los archivos físicos en DATA_DIR/media/.
 */
export function deleteSessionsByIds(sessionIds: number[]): DeleteSessionsResult {
  const uniqueIds = Array.from(
    new Set(sessionIds.filter((id) => Number.isInteger(id) && id > 0))
  );
  if (uniqueIds.length === 0) {
    return { deletedSessions: 0, deletedCampaigns: 0, deletedMediaFiles: 0 };
  }

  const outcome = db.transaction((tx) => {
    const campRows = tx
      .select({ id: campaigns.id })
      .from(campaigns)
      .where(inArray(campaigns.sessionId, uniqueIds))
      .all();
    const campIds = campRows.map((c) => c.id);

    const mediaPaths: string[] = [];
    const sessAtts = tx
      .select({ filePath: attachments.filePath })
      .from(attachments)
      .where(inArray(attachments.sessionId, uniqueIds))
      .all();
    for (const a of sessAtts) mediaPaths.push(a.filePath);

    if (campIds.length > 0) {
      const campAtts = tx
        .select({ filePath: attachments.filePath })
        .from(attachments)
        .where(inArray(attachments.campaignId, campIds))
        .all();
      for (const a of campAtts) mediaPaths.push(a.filePath);
    }

    const deleted = tx
      .delete(sessions)
      .where(inArray(sessions.id, uniqueIds))
      .returning({ id: sessions.id })
      .all();

    return {
      deletedSessions: deleted.length,
      deletedCampaigns: campIds.length,
      mediaPaths: Array.from(new Set(mediaPaths)),
    };
  });

  let deletedMediaFiles = 0;
  for (const relPath of outcome.mediaPaths) {
    try {
      const absPath = resolveSafeMediaPath(relPath);
      if (fs.existsSync(absPath)) {
        fs.unlinkSync(absPath);
        deletedMediaFiles += 1;
      }
    } catch {
      // Si el archivo ya no existe en disco, continuar limpiamente
    }
  }

  return {
    deletedSessions: outcome.deletedSessions,
    deletedCampaigns: outcome.deletedCampaigns,
    deletedMediaFiles,
  };
}

/**
 * Cambia la versión de estrategia (o notas) de una sesión ya importada.
 */
export function updateSessionMetadata(
  sessionId: number,
  patch: { strategyVersionId?: number; notes?: string | null }
) {
  return db.transaction((tx) => {
    const existing = tx
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .get();

    if (!existing) {
      throw new Error('Sesión no encontrada.');
    }

    if (patch.strategyVersionId !== undefined) {
      const currentVer = tx
        .select()
        .from(strategyVersions)
        .where(eq(strategyVersions.id, existing.strategyVersionId))
        .get();
      const targetVer = tx
        .select()
        .from(strategyVersions)
        .where(eq(strategyVersions.id, patch.strategyVersionId))
        .get();

      if (!targetVer) {
        throw new Error('La versión seleccionada no existe.');
      }
      if (currentVer && targetVer.strategyId !== currentVer.strategyId) {
        throw new Error(
          'La versión debe pertenecer a la misma estrategia de la sesión.'
        );
      }

      // Verificar si ya existe otra sesión idéntica bajo la versión destino para evitar duplicidad silenciosa
      const collision = tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(
          and(
            eq(sessions.accountId, existing.accountId),
            eq(sessions.strategyVersionId, patch.strategyVersionId),
            eq(sessions.sessionDate, existing.sessionDate),
            eq(sessions.instrument, existing.instrument),
            eq(sessions.environment, existing.environment)
          )
        )
        .get();

      if (collision && collision.id !== existing.id) {
        // Mover campañas de esta sesión a la sesión destino y eliminar la sesión vacía
        tx.update(campaigns)
          .set({ sessionId: collision.id })
          .where(eq(campaigns.sessionId, existing.id))
          .run();
        tx.update(attachments)
          .set({ sessionId: collision.id })
          .where(eq(attachments.sessionId, existing.id))
          .run();
        tx.delete(sessions).where(eq(sessions.id, existing.id)).run();
        return tx
          .select()
          .from(sessions)
          .where(eq(sessions.id, collision.id))
          .get();
      }
    }

    return tx
      .update(sessions)
      .set({
        strategyVersionId:
          patch.strategyVersionId ?? existing.strategyVersionId,
        notes:
          patch.notes !== undefined ? patch.notes || null : existing.notes,
      })
      .where(eq(sessions.id, sessionId))
      .returning()
      .get();
  });
}
