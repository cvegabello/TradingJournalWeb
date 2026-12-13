import crypto from 'node:crypto';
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
import { SessionLockError } from './api-utils';
import {
  listAccountsWithCounts,
  listStrategiesWithVersions,
  type AccountWithCount,
  type StrategyWithVersions,
} from './catalogs';
import { recordIngestLog } from './ingest-logs';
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
  isSessionLocked: boolean;
  sessionLockReason?: string;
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
  fileName?: string | null;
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

      // Verificar si la llave (Fecha + Estrategia/Versión + Cuenta + Instrumento + Entorno) ya tiene sesión
      let isSessionLocked = false;
      let sessionLockReason: string | undefined;
      if (matchedAccount && activeVersion) {
        const existingSess = db
          .select({
            id: sessions.id,
            isSealed: sessions.isSealed,
            sourceOrigin: sessions.sourceOrigin,
          })
          .from(sessions)
          .where(
            and(
              eq(sessions.accountId, matchedAccount.id),
              eq(sessions.strategyVersionId, activeVersion.id),
              eq(sessions.sessionDate, sess.sessionDate),
              eq(sessions.instrument, sess.instrument),
              eq(sessions.environment, sess.inferredEnvironment)
            )
          )
          .get();

        if (existingSess) {
          isSessionLocked = true;
          sessionLockReason = `Ya existe una sesión ${
            existingSess.isSealed ? 'sellada' : 'abierta'
          } para ${sess.sessionDate} · ${sess.strategyCode} ${
            activeVersion.versionTag
          } · ${sess.accountName}. Elimínala en Cargas para re-importar.`;
        }
      }

      const previewCampaigns: PreviewCampaign[] = sess.campaigns.map((camp) => {
        const isDuplicate = existingUids.has(camp.externalUid);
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
        isSessionLocked,
        sessionLockReason,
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

interface CommittedBatchAuditItem {
  accountName: string;
  strategyVersion: string;
  sessionDate: string;
  firstEntryTime: string;
  campaignsCount: number;
  legsCount: number;
  netPnl: number;
  sourceRef: string;
}

export function commitImportedBatches(batches: CommitBatchInput[]) {
  const firstBatch = batches[0];
  let activeAuditContext: {
    accountName: string;
    strategyVersion: string;
    sessionDate: string;
    tradeTime: string;
    sourceRef: string;
  } = {
    accountName: firstBatch?.accountName || 'Desconocida',
    strategyVersion: firstBatch
      ? `${firstBatch.strategyCode} ${firstBatch.customVersionTag || ''}`.trim()
      : 'Desconocida',
    sessionDate: firstBatch?.sessionDate || '',
    tradeTime:
      firstBatch?.campaigns[0]?.entryTime || firstBatch?.sessionDate || '',
    sourceRef: firstBatch?.fileName || 'CSV_IMPORT',
  };

  try {
    const auditLogsToRecord: CommittedBatchAuditItem[] = [];

    const summary = db.transaction((tx) => {
      let insertedCampaigns = 0;
      let skippedDuplicates = 0;
      let insertedLegs = 0;
      let insertedNetPnl = 0;
      let sessionsCreatedOrUpdated = 0;

      for (const batch of batches) {
        if (batch.campaigns.length === 0) {
          throw new SessionLockError(
            `El lote ${batch.sessionDate} · ${batch.strategyCode} (${batch.accountName}) no contiene campañas válidas para importar.`
          );
        }

        const batchRunId = `csv_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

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

        let resolvedVersionTag = (batch.customVersionTag || '').trim() || 'v1.0';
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
          } else {
            resolvedVersionTag = validVer.versionTag;
          }
        }

        if (!strategyVersionId) {
          let ver = tx
            .select()
            .from(strategyVersions)
            .where(
              and(
                eq(strategyVersions.strategyId, strategy.id),
                eq(strategyVersions.versionTag, resolvedVersionTag)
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
                versionTag: resolvedVersionTag,
                isActive: existingVersions.length === 0,
                changelog: 'Versión creada al importar reporte NT8',
              })
              .returning()
              .get();
          }
          strategyVersionId = ver.id;
          resolvedVersionTag = ver.versionTag;
        }

        activeAuditContext = {
          accountName: account.name,
          strategyVersion: `${strategy.codeName} ${resolvedVersionTag}`,
          sessionDate: batch.sessionDate,
          tradeTime: batch.campaigns[0]?.entryTime || batch.sessionDate,
          sourceRef: batch.fileName || batchRunId,
        };

        // 3. Regla estricta de Candado: si YA existe una sesión para esa llave, rechazar 100%
        const existingSession = tx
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

        if (existingSession) {
          throw new SessionLockError(
            `Sesión bloqueada (${batch.sessionDate} · ${strategy.codeName} ${resolvedVersionTag} · ${account.name}): ya existe una sesión ${
              existingSession.isSealed ? 'sellada' : 'abierta'
            } (${existingSession.sourceOrigin || 'existente'}). Elimina la sesión en Cargas antes de volver a importar ese día.`
          );
        }

        // 4. Verificar si alguna campaña del archivo ya existe en BD (rechazo estricto para CSV)
        const uids = batch.campaigns.map((c) => c.externalUid);
        const existingCampUids = new Set<string>();
        if (uids.length > 0) {
          const foundCamps = tx
            .select({ externalUid: campaigns.externalUid })
            .from(campaigns)
            .where(inArray(campaigns.externalUid, uids))
            .all();
          for (const row of foundCamps) {
            existingCampUids.add(row.externalUid);
          }
        }

        if (existingCampUids.size > 0) {
          skippedDuplicates += existingCampUids.size;
          throw new SessionLockError(
            `Archivo rechazado por duplicidad (${batch.sessionDate} · ${strategy.codeName} ${resolvedVersionTag} · ${account.name}): ${existingCampUids.size} campaña(s) ya existen en la base de datos.`
          );
        }

        // 5. Crear Sesión nueva sellada (CSV_IMPORT)
        const session = tx
          .insert(sessions)
          .values({
            accountId: account.id,
            strategyVersionId,
            sessionDate: batch.sessionDate,
            instrument: batch.instrument,
            environment: batch.environment,
            isZeroTradeDay: false,
            runId: batchRunId,
            isSealed: true,
            sourceOrigin: 'CSV_IMPORT',
            notes:
              batch.sessionNotes?.trim() ||
              (batch.fileName ? `Archivo: ${batch.fileName}` : null),
          })
          .returning()
          .get();
        sessionsCreatedOrUpdated += 1;

        // 6. Insertar Campañas y Patas del lote completo
        let batchLegs = 0;
        let batchNet = 0;

        for (const camp of batch.campaigns) {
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
            batchLegs += camp.legs.length;
          }

          insertedCampaigns += 1;
          insertedNetPnl = round2(insertedNetPnl + camp.netPnl);
          batchNet = round2(batchNet + camp.netPnl);
        }

        auditLogsToRecord.push({
          accountName: account.name,
          strategyVersion: `${strategy.codeName} ${resolvedVersionTag}`,
          sessionDate: batch.sessionDate,
          firstEntryTime: batch.campaigns[0]?.entryTime || batch.sessionDate,
          campaignsCount: batch.campaigns.length,
          legsCount: batchLegs,
          netPnl: batchNet,
          sourceRef: batch.fileName || batchRunId,
        });
      }

      return {
        insertedCampaigns,
        insertedLegs,
        skippedDuplicates,
        insertedNetPnl,
        sessionsCreatedOrUpdated,
      };
    });

    for (const item of auditLogsToRecord) {
      const pnlFmt = `${item.netPnl >= 0 ? '+' : '-'}$${Math.abs(
        item.netPnl
      ).toFixed(2)}`;
      recordIngestLog({
        tradeTime: item.firstEntryTime,
        sessionDate: item.sessionDate,
        strategyVersion: item.strategyVersion,
        accountName: item.accountName,
        origin: 'CSV_IMPORT',
        status: 'CARGADO',
        description: `Aceptado · ${item.campaignsCount} campaña(s) (${item.legsCount} patas)`,
        sourceRef: item.sourceRef,
        summaryText: `CSV · ${pnlFmt}`,
      });
    }

    return summary;
  } catch (error) {
    const errorMsg =
      error instanceof Error
        ? error.message
        : 'Error confirmando la importación CSV/Excel.';
    recordIngestLog({
      tradeTime: activeAuditContext.tradeTime,
      sessionDate: activeAuditContext.sessionDate || null,
      strategyVersion: activeAuditContext.strategyVersion,
      accountName: activeAuditContext.accountName,
      origin: 'CSV_IMPORT',
      status: 'FAIL',
      description: errorMsg,
      sourceRef: activeAuditContext.sourceRef,
    });
    throw error;
  }
}
