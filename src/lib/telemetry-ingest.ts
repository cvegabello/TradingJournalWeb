import fs from 'node:fs';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/db';
import {
  ACCOUNT_TYPES,
  accounts,
  campaigns,
  DIRECTIONS,
  ENVIRONMENTS,
  sessions,
  strategies,
  strategyVersions,
  tradeLegs,
} from '@/db/schema';
import { parseNt8DateTime, round2 } from './nt8-parser';
import {
  ensureDataDirectories,
  getInboxDir,
  getInboxFailedDir,
  getInboxProcessedDir,
} from './storage';

const telemetryLegSchema = z.object({
  entryName: z.string().trim().min(1),
  exitName: z.string().trim().min(1),
  qty: z.number().int().positive(),
  entryPrice: z.number().finite(),
  exitPrice: z.number().finite(),
  entryTime: z.string().trim().min(1),
  exitTime: z.string().trim().min(1),
  netPnl: z.number().finite(),
  commission: z.number().finite().default(0),
  bars: z.number().int().min(0).default(0),
  mae: z.number().finite().default(0),
  mfe: z.number().finite().default(0),
});

const telemetryCampaignSchema = z.object({
  externalUid: z.string().trim().min(1, 'externalUid es obligatorio.'),
  setupName: z.string().trim().min(1),
  direction: z.enum(DIRECTIONS),
  entryTime: z.string().trim().min(1),
  exitTime: z.string().trim().min(1),
  telemetry: z.record(z.unknown()).optional().nullable(),
  rawLog: z.string().optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).optional(),
  traderNotes: z.string().optional().nullable(),
  legs: z.array(telemetryLegSchema).min(1, 'Debe incluir al menos una pata.'),
});

export const nt8TelemetryPayloadSchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    account: z.object({
      name: z.string().trim().min(1),
      type: z.enum(ACCOUNT_TYPES).optional(),
    }),
    strategy: z.object({
      codeName: z.string().trim().min(1),
      version: z.string().trim().min(1),
    }),
    session: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      instrument: z.string().trim().min(1),
      environment: z.enum(ENVIRONMENTS),
      parameters: z.record(z.unknown()).optional().nullable(),
      isZeroTradeDay: z.boolean().optional().default(false),
      notes: z.string().optional().nullable(),
    }),
    campaign: telemetryCampaignSchema.optional(),
  })
  .refine(
    (data) => Boolean(data.campaign) || data.session.isZeroTradeDay === true,
    {
      message:
        'Debe incluir "campaign" o marcar "session.isZeroTradeDay = true".',
      path: ['campaign'],
    }
  );

export type Nt8TelemetryPayload = z.infer<typeof nt8TelemetryPayloadSchema>;

export interface IngestResult {
  status: 'created' | 'enriched' | 'skipped' | 'zero_trade_recorded';
  campaignId?: number;
  sessionId: number;
  externalUid?: string;
}

export function ingestTelemetryPayload(rawInput: unknown): IngestResult {
  const payload = nt8TelemetryPayloadSchema.parse(rawInput);

  return db.transaction((tx) => {
    // 1. Resolver o auto-crear Cuenta
    let account = tx
      .select()
      .from(accounts)
      .where(
        and(
          eq(accounts.traderId, 'default'),
          eq(accounts.name, payload.account.name)
        )
      )
      .get();

    if (!account) {
      account = tx
        .insert(accounts)
        .values({
          traderId: 'default',
          name: payload.account.name,
          accountType:
            payload.account.type ??
            (payload.session.environment === 'LIVE'
              ? 'LIVE'
              : payload.session.environment === 'PLAYBACK'
                ? 'PLAYBACK'
                : 'SIM'),
          initialBalance: 0,
          notes: 'Auto-registrada vía contrato JSON Opción C',
        })
        .returning()
        .get();
    }

    // 2. Resolver o auto-crear Estrategia + Versión
    let strategy = tx
      .select()
      .from(strategies)
      .where(
        and(
          eq(strategies.traderId, 'default'),
          eq(strategies.codeName, payload.strategy.codeName)
        )
      )
      .get();

    if (!strategy) {
      strategy = tx
        .insert(strategies)
        .values({
          traderId: 'default',
          codeName: payload.strategy.codeName,
          displayName: payload.strategy.codeName,
          description: 'Auto-registrada vía contrato JSON Opción C',
        })
        .returning()
        .get();
    }

    let version = tx
      .select()
      .from(strategyVersions)
      .where(
        and(
          eq(strategyVersions.strategyId, strategy.id),
          eq(strategyVersions.versionTag, payload.strategy.version)
        )
      )
      .get();

    if (!version) {
      const siblingVersions = tx
        .select({ id: strategyVersions.id })
        .from(strategyVersions)
        .where(eq(strategyVersions.strategyId, strategy.id))
        .all();

      version = tx
        .insert(strategyVersions)
        .values({
          strategyId: strategy.id,
          versionTag: payload.strategy.version,
          isActive: siblingVersions.length === 0,
          defaultParamsJson: payload.session.parameters
            ? JSON.stringify(payload.session.parameters, null, 2)
            : null,
          changelog: 'Auto-registrada vía ingesta JSON Opción C',
        })
        .returning()
        .get();
    }

    // 3. Buscar o crear Sesión
    const paramsStr = payload.session.parameters
      ? JSON.stringify(payload.session.parameters)
      : null;

    let session = tx
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.accountId, account.id),
          eq(sessions.strategyVersionId, version.id),
          eq(sessions.sessionDate, payload.session.date),
          eq(sessions.instrument, payload.session.instrument),
          eq(sessions.environment, payload.session.environment)
        )
      )
      .get();

    if (!session) {
      session = tx
        .insert(sessions)
        .values({
          accountId: account.id,
          strategyVersionId: version.id,
          sessionDate: payload.session.date,
          instrument: payload.session.instrument,
          environment: payload.session.environment,
          parametersJson: paramsStr,
          isZeroTradeDay: !payload.campaign && payload.session.isZeroTradeDay,
          notes: payload.session.notes || null,
        })
        .returning()
        .get();
    } else if (payload.campaign && session.isZeroTradeDay) {
      session = tx
        .update(sessions)
        .set({ isZeroTradeDay: false })
        .where(eq(sessions.id, session.id))
        .returning()
        .get();
    }

    if (!payload.campaign) {
      return {
        status: 'zero_trade_recorded',
        sessionId: session.id,
      };
    }

    // 4. Idempotencia de Campaña por externalUid
    const c = payload.campaign;
    const existingCamp = tx
      .select()
      .from(campaigns)
      .where(eq(campaigns.externalUid, c.externalUid))
      .get();

    if (existingCamp) {
      const needsTelemetry = !existingCamp.telemetryJson && Boolean(c.telemetry);
      const needsRawLog =
        (!existingCamp.rawLog || !existingCamp.rawLog.trim()) &&
        Boolean(c.rawLog && c.rawLog.trim());

      if (needsTelemetry || needsRawLog) {
        tx.update(campaigns)
          .set({
            telemetryJson: needsTelemetry
              ? JSON.stringify(c.telemetry)
              : existingCamp.telemetryJson,
            rawLog: needsRawLog ? c.rawLog || null : existingCamp.rawLog,
          })
          .where(eq(campaigns.id, existingCamp.id))
          .run();

        return {
          status: 'enriched',
          campaignId: existingCamp.id,
          sessionId: existingCamp.sessionId,
          externalUid: existingCamp.externalUid,
        };
      }

      return {
        status: 'skipped',
        campaignId: existingCamp.id,
        sessionId: existingCamp.sessionId,
        externalUid: existingCamp.externalUid,
      };
    }

    // 5. Consolidar Campaña y Patas nuevas
    let totalQty = 0;
    let netPnl = 0;
    let commission = 0;
    let maeMax = 0;
    let mfeMax = 0;

    for (const leg of c.legs) {
      totalQty += leg.qty;
      netPnl += leg.netPnl;
      commission += leg.commission;
      if (leg.mae > maeMax) maeMax = leg.mae;
      if (leg.mfe > mfeMax) mfeMax = leg.mfe;
    }

    const roundedNet = round2(netPnl);
    const roundedComm = round2(commission);
    const roundedGross = round2(roundedNet + roundedComm);

    const normalizedEntry = parseNt8DateTime(c.entryTime).iso;
    const normalizedExit = parseNt8DateTime(c.exitTime).iso;

    const insertedCamp = tx
      .insert(campaigns)
      .values({
        sessionId: session.id,
        externalUid: c.externalUid,
        setupName: c.setupName,
        direction: c.direction,
        entryTime: normalizedEntry,
        exitTime: normalizedExit,
        totalQty,
        grossPnl: roundedGross,
        commission: roundedComm,
        netPnl: roundedNet,
        maeMax: round2(maeMax),
        mfeMax: round2(mfeMax),
        telemetryJson: c.telemetry ? JSON.stringify(c.telemetry) : null,
        rawLog: c.rawLog || null,
        tagsJson: c.tags?.length ? JSON.stringify(c.tags) : null,
        traderNotes: c.traderNotes || null,
      })
      .returning()
      .get();

    tx.insert(tradeLegs)
      .values(
        c.legs.map((leg) => ({
          campaignId: insertedCamp.id,
          entryName: leg.entryName,
          exitName: leg.exitName,
          qty: leg.qty,
          entryPrice: leg.entryPrice,
          exitPrice: leg.exitPrice,
          entryTime: parseNt8DateTime(leg.entryTime).iso,
          exitTime: parseNt8DateTime(leg.exitTime).iso,
          netPnl: round2(leg.netPnl),
          commission: round2(leg.commission),
          bars: leg.bars,
          mae: round2(leg.mae),
          mfe: round2(leg.mfe),
        }))
      )
      .run();

    return {
      status: 'created',
      campaignId: insertedCamp.id,
      sessionId: session.id,
      externalUid: insertedCamp.externalUid,
    };
  });
}

export interface InboxProcessSummary {
  pendingFound: number;
  processed: number;
  failed: number;
  details: Array<{
    fileName: string;
    outcome: 'processed' | 'failed';
    status?: IngestResult['status'];
    error?: string;
  }>;
}

export function listPendingInboxFiles(): string[] {
  ensureDataDirectories();
  const inboxDir = getInboxDir();
  return fs
    .readdirSync(inboxDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
    .map((entry) => entry.name)
    .sort();
}

function moveFileSafe(sourcePath: string, targetDir: string, fileName: string): string {
  let destPath = path.join(targetDir, fileName);
  if (fs.existsSync(destPath)) {
    const ext = path.extname(fileName);
    const base = path.basename(fileName, ext);
    destPath = path.join(targetDir, `${base}_${Date.now()}${ext}`);
  }
  fs.renameSync(sourcePath, destPath);
  return destPath;
}

/**
 * Procesa todos los archivos .json colocados en <DATA_DIR>/inbox/,
 * moviéndolos a inbox/processed/ o inbox/failed/.
 */
export function processInboxDirectory(): InboxProcessSummary {
  ensureDataDirectories();
  const inboxDir = getInboxDir();
  const processedDir = getInboxProcessedDir();
  const failedDir = getInboxFailedDir();

  const files = listPendingInboxFiles();
  const details: InboxProcessSummary['details'] = [];
  let processed = 0;
  let failed = 0;

  for (const fileName of files) {
    const fullPath = path.join(inboxDir, fileName);
    try {
      const rawText = fs.readFileSync(fullPath, 'utf8');
      const parsedJson = JSON.parse(rawText);
      const result = ingestTelemetryPayload(parsedJson);
      moveFileSafe(fullPath, processedDir, fileName);
      processed += 1;
      details.push({
        fileName,
        outcome: 'processed',
        status: result.status,
      });
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Error procesando JSON.';
      const movedFailed = moveFileSafe(fullPath, failedDir, fileName);
      fs.writeFileSync(`${movedFailed}.error.txt`, errorMsg, 'utf8');
      failed += 1;
      details.push({
        fileName,
        outcome: 'failed',
        error: errorMsg,
      });
    }
  }

  return {
    pendingFound: files.length,
    processed,
    failed,
    details,
  };
}
