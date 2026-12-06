import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@/db';
import {
  accounts,
  campaigns,
  sessions,
  strategies,
  strategyVersions,
  tradeLegs,
  type AccountType,
  type TradingEnvironment,
} from '@/db/schema';
import {
  listAccountsWithCounts,
  listStrategiesWithVersions,
  type AccountWithCount,
  type StrategyWithVersions,
} from './catalogs';
import {
  round2,
  type ParseNt8Result,
  type ParsedNt8Campaign,
} from './nt8-parser';

export interface PreviewCampaign extends ParsedNt8Campaign {
  isDuplicate: boolean;
}

export interface PreviewSessionBatch {
  fileName: string;
  groupKey: string;
  accountName: string;
  strategyCode: string;
  instrument: string;
  sessionDate: string;
  inferredEnvironment: TradingEnvironment;
  matchedAccount: AccountWithCount | null;
  matchedStrategy: StrategyWithVersions | null;
  defaultVersionId: number | null;
  newCount: number;
  duplicateCount: number;
  newNetPnl: number;
  totalNetPnl: number;
  campaigns: PreviewCampaign[];
}

export interface ImportPreviewResponse {
  files: Array<{
    fileName: string;
    totalRowsRead: number;
    warnings: string[];
  }>;
  batches: PreviewSessionBatch[];
  summary: {
    totalCampaigns: number;
    newCampaigns: number;
    duplicateCampaigns: number;
    newNetPnl: number;
  };
}

export interface CommitBatchInput {
  accountName: string;
  strategyCode: string;
  instrument: string;
  sessionDate: string;
  environment: TradingEnvironment;
  strategyVersionId?: number | null;
  customVersionTag?: string | null;
  sessionNotes?: string | null;
  campaigns: ParsedNt8Campaign[];
}

function inferAccountType(accountName: string): AccountType {
  const upper = accountName.toUpperCase();
  if (upper.includes('PLAYBACK') || upper.includes('REPLAY')) return 'PLAYBACK';
  if (upper.includes('LIVE') || upper.includes('REAL')) return 'LIVE';
  if (upper.includes('PROP') || upper.includes('APEX') || upper.includes('TOPSTEP')) {
    return 'PROP';
  }
  return 'SIM';
}

export function buildImportPreview(
  parsedFiles: ParseNt8Result[]
): ImportPreviewResponse {
  const existingAccounts = listAccountsWithCounts();
  const existingStrategies = listStrategiesWithVersions();

  const accountMap = new Map(
    existingAccounts.map((a) => [a.name.toLowerCase(), a])
  );
  const strategyMap = new Map(
    existingStrategies.map((s) => [s.codeName.toLowerCase(), s])
  );

  const allUids: string[] = [];
  for (const file of parsedFiles) {
    for (const sess of file.sessions) {
      for (const camp of sess.campaigns) {
        allUids.push(camp.externalUid);
      }
    }
  }

  const existingUids = new Set<string>();
  if (allUids.length > 0) {
    // Consultar en bloques seguros para SQLite
    const chunkSize = 400;
    for (let i = 0; i < allUids.length; i += chunkSize) {
      const slice = allUids.slice(i, i + chunkSize);
      const found = db
        .select({ externalUid: campaigns.externalUid })
        .from(campaigns)
        .where(inArray(campaigns.externalUid, slice))
        .all();
      for (const row of found) {
        existingUids.add(row.externalUid);
      }
    }
  }

  const batches: PreviewSessionBatch[] = [];
  let totalCampaigns = 0;
  let newCampaigns = 0;
  let duplicateCampaigns = 0;
  let newNetPnl = 0;

  for (const file of parsedFiles) {
    for (const sess of file.sessions) {
      const matchedAccount =
        accountMap.get(sess.accountName.toLowerCase()) ?? null;
      const matchedStrategy =
        strategyMap.get(sess.strategyCode.toLowerCase()) ?? null;

      const activeVersion =
        matchedStrategy?.versions.find((v) => v.isActive) ??
        matchedStrategy?.versions[0] ??
        null;

      const previewCampaigns: PreviewCampaign[] = sess.campaigns.map((camp) => {
        const isDuplicate = existingUids.has(camp.externalUid);
        // También evitar duplicados dentro del mismo lote multi-archivo
        if (!isDuplicate) {
          existingUids.add(camp.externalUid);
        }
        return {
          ...camp,
          isDuplicate,
        };
      });

      const batchNew = previewCampaigns.filter((c) => !c.isDuplicate);
      const batchDup = previewCampaigns.length - batchNew.length;
      const batchNewNetPnl = round2(
        batchNew.reduce((acc, c) => acc + c.netPnl, 0)
      );

      totalCampaigns += previewCampaigns.length;
      newCampaigns += batchNew.length;
      duplicateCampaigns += batchDup;
      newNetPnl = round2(newNetPnl + batchNewNetPnl);

      batches.push({
        fileName: file.fileName,
        groupKey: `${file.fileName}|${sess.groupKey}`,
        accountName: sess.accountName,
        strategyCode: sess.strategyCode,
        instrument: sess.instrument,
        sessionDate: sess.sessionDate,
        inferredEnvironment: sess.inferredEnvironment,
        matchedAccount,
        matchedStrategy,
        defaultVersionId: activeVersion?.id ?? null,
        newCount: batchNew.length,
        duplicateCount: batchDup,
        newNetPnl: batchNewNetPnl,
        totalNetPnl: sess.totalNetPnl,
        campaigns: previewCampaigns,
      });
    }
  }

  return {
    files: parsedFiles.map((f) => ({
      fileName: f.fileName,
      totalRowsRead: f.totalRowsRead,
      warnings: f.warnings,
    })),
    batches,
    summary: {
      totalCampaigns,
      newCampaigns,
      duplicateCampaigns,
      newNetPnl,
    },
  };
}

export function commitImportedBatches(batches: CommitBatchInput[]) {
  return db.transaction((tx) => {
    let insertedCampaigns = 0;
    let skippedDuplicates = 0;
    let insertedLegs = 0;
    let insertedNetPnl = 0;
    let sessionsCreatedOrUpdated = 0;

    for (const batch of batches) {
      // 1. Resolver o crear Cuenta
      let account = tx
        .select()
        .from(accounts)
        .where(
          and(
            eq(accounts.traderId, 'default'),
            eq(accounts.name, batch.accountName)
          )
        )
        .get();

      if (!account) {
        account = tx
          .insert(accounts)
          .values({
            traderId: 'default',
            name: batch.accountName,
            accountType: inferAccountType(batch.accountName),
            initialBalance: 0,
            notes: 'Creada automáticamente al importar reporte NT8',
          })
          .returning()
          .get();
      }

      // 2. Resolver o crear Estrategia y Versión
      let strategyVersionId = batch.strategyVersionId ?? null;

      let strategy = tx
        .select()
        .from(strategies)
        .where(
          and(
            eq(strategies.traderId, 'default'),
            eq(strategies.codeName, batch.strategyCode)
          )
        )
        .get();

      if (!strategy) {
        strategy = tx
          .insert(strategies)
          .values({
            traderId: 'default',
            codeName: batch.strategyCode,
            displayName: batch.strategyCode,
            description: 'Creada automáticamente al importar reporte NT8',
          })
          .returning()
          .get();
      }

      if (strategyVersionId) {
        const validVer = tx
          .select()
          .from(strategyVersions)
          .where(
            and(
              eq(strategyVersions.id, strategyVersionId),
              eq(strategyVersions.strategyId, strategy.id)
            )
          )
          .get();
        if (!validVer) {
          strategyVersionId = null;
        }
      }

      if (!strategyVersionId) {
        const tag = (batch.customVersionTag || '').trim() || 'v1.0';
        let ver = tx
          .select()
          .from(strategyVersions)
          .where(
            and(
              eq(strategyVersions.strategyId, strategy.id),
              eq(strategyVersions.versionTag, tag)
            )
          )
          .get();

        if (!ver) {
          const existingVersions = tx
            .select({ id: strategyVersions.id })
            .from(strategyVersions)
            .where(eq(strategyVersions.strategyId, strategy.id))
            .all();

          ver = tx
            .insert(strategyVersions)
            .values({
              strategyId: strategy.id,
              versionTag: tag,
              isActive: existingVersions.length === 0,
              changelog: 'Versión creada al importar reporte NT8',
            })
            .returning()
            .get();
        }
        strategyVersionId = ver.id;
      }

      // 3. Filtrar campañas nuevas dentro de la transacción (idempotencia estricta)
      const candidates: ParsedNt8Campaign[] = [];
      for (const camp of batch.campaigns) {
        const exists = tx
          .select({ id: campaigns.id })
          .from(campaigns)
          .where(eq(campaigns.externalUid, camp.externalUid))
          .get();

        if (exists) {
          skippedDuplicates += 1;
        } else {
          candidates.push(camp);
        }
      }

      if (candidates.length === 0) {
        continue;
      }

      // 4. Buscar o crear Sesión
      let session = tx
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.accountId, account.id),
            eq(sessions.strategyVersionId, strategyVersionId),
            eq(sessions.sessionDate, batch.sessionDate),
            eq(sessions.instrument, batch.instrument),
            eq(sessions.environment, batch.environment)
          )
        )
        .get();

      if (!session) {
        session = tx
          .insert(sessions)
          .values({
            accountId: account.id,
            strategyVersionId,
            sessionDate: batch.sessionDate,
            instrument: batch.instrument,
            environment: batch.environment,
            isZeroTradeDay: false,
            notes: batch.sessionNotes || null,
          })
          .returning()
          .get();
      } else if (session.isZeroTradeDay) {
        // Si estaba marcada como $0.00 y ahora llegan trades, se normaliza
        session = tx
          .update(sessions)
          .set({ isZeroTradeDay: false })
          .where(eq(sessions.id, session.id))
          .returning()
          .get();
      }
      sessionsCreatedOrUpdated += 1;

      // 5. Insertar Campañas y Patas
      for (const camp of candidates) {
        const createdCamp = tx
          .insert(campaigns)
          .values({
            sessionId: session.id,
            externalUid: camp.externalUid,
            setupName: camp.setupName,
            direction: camp.direction,
            entryTime: camp.entryTime,
            exitTime: camp.exitTime,
            totalQty: camp.totalQty,
            grossPnl: camp.grossPnl,
            commission: camp.commission,
            netPnl: camp.netPnl,
            maeMax: camp.maeMax,
            mfeMax: camp.mfeMax,
          })
          .returning()
          .get();

        if (camp.legs.length > 0) {
          tx.insert(tradeLegs)
            .values(
              camp.legs.map((leg) => ({
                campaignId: createdCamp.id,
                externalUid: leg.externalUid,
                entryName: leg.entryName,
                exitName: leg.exitName,
                qty: leg.qty,
                entryPrice: leg.entryPrice,
                exitPrice: leg.exitPrice,
                entryTime: leg.entryTime,
                exitTime: leg.exitTime,
                netPnl: leg.netPnl,
                commission: leg.commission,
                bars: leg.bars,
                mae: leg.mae,
                mfe: leg.mfe,
              }))
            )
            .run();
          insertedLegs += camp.legs.length;
        }

        insertedCampaigns += 1;
        insertedNetPnl = round2(insertedNetPnl + camp.netPnl);
      }
    }

    return {
      insertedCampaigns,
      insertedLegs,
      skippedDuplicates,
      insertedNetPnl,
      sessionsCreatedOrUpdated,
    };
  });
}
