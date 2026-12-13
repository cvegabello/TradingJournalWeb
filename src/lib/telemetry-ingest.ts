import fs from 'node:fs';
import path from 'node:path';
import { and, eq, sql } from 'drizzle-orm';
import { ZodError, z } from 'zod';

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
  type SourceOrigin,
} from '@/db/schema';
import { SessionLockError } from './api-utils';
import {
  extractMetadataFromRawPayload,
  recordIngestLog,
} from './ingest-logs';
import { parseNt8DateTime, round2 } from './nt8-parser';
import {
  ensureDataDirectories,
  getInboxDir,
  getInboxFailedDir,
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
      runId: z.string().trim().min(1).optional(),
      sealSession: z.boolean().optional().default(false),
      transportNote: z.string().optional().nullable(),
    }),
    campaign: telemetryCampaignSchema.optional(),
  })
  .refine(
    (data) =>
      Boolean(data.campaign) ||
      data.session.isZeroTradeDay === true ||
      data.session.sealSession === true,
    {
      message:
        'Debe incluir "campaign", marcar "session.isZeroTradeDay = true" o enviar "session.sealSession = true".',
      path: ['campaign'],
    }
  );

export type Nt8TelemetryPayload = z.infer<typeof nt8TelemetryPayloadSchema>;

export interface IngestResult {
  status:
    | 'created'
    | 'enriched'
    | 'skipped'
    | 'zero_trade_recorded'
    | 'session_sealed';
  campaignId?: number;
  sessionId: number;
  externalUid?: string;
}

export interface IngestTelemetryOptions {
  origin?: SourceOrigin;
  sourceRef?: string;
  skipErrorLog?: boolean;
}

function formatErrorForLog(error: unknown): string {
  if (error instanceof ZodError) {
    const details = error.errors
      .map((issue) => `${issue.path.join('.') || 'campo'}: ${issue.message}`)
      .join('; ');
    return `Validación Zod fallida: ${details}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Error desconocido procesando telemetría NT8.';
}

export function ingestTelemetryPayload(
  rawInput: unknown,
  options: IngestTelemetryOptions = {}
): IngestResult {
  const origin: SourceOrigin = options.origin ?? 'NT8_HTTP';
  const meta = extractMetadataFromRawPayload(rawInput);

  try {
    const payload = nt8TelemetryPayloadSchema.parse(rawInput);
    const incomingRunId = payload.session.runId?.trim() || null;

    let normalizedEntryTime: string | null = null;
    let computedNetPnl = 0;
    let legsCount = 0;

    const result = db.transaction((tx): IngestResult => {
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

      // 3. Buscar Sesión por llave estricta (Cuenta + Estrategia/Versión + Fecha + Instrumento + Entorno)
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

      const c = payload.campaign;
      const existingCamp = c
        ? tx
            .select()
            .from(campaigns)
            .where(eq(campaigns.externalUid, c.externalUid))
            .get()
        : undefined;

      const needsEnrichment = Boolean(
        existingCamp &&
          c &&
          ((!existingCamp.telemetryJson && Boolean(c.telemetry)) ||
            ((!existingCamp.rawLog || !existingCamp.rawLog.trim()) &&
              Boolean(c.rawLog && c.rawLog.trim())))
      );

      if (!session) {
        // Si ya existe la campaña con el mismo externalUid en otra sesión (raro), enriquecer o bloquear
        if (existingCamp && !needsEnrichment) {
          throw new SessionLockError(
            `Campaña duplicada (${c?.externalUid}) ya pertenece a otra sesión registrada.`
          );
        }

        const shouldSealOnCreate = Boolean(
          payload.session.sealSession ||
            (!c && payload.session.isZeroTradeDay)
        );
        const defaultNote =
          origin === 'NT8_INBOX'
            ? 'Auto NT8 · Inbox'
            : 'Auto NT8 · Opción C';

        session = tx
          .insert(sessions)
          .values({
            accountId: account.id,
            strategyVersionId: version.id,
            sessionDate: payload.session.date,
            instrument: payload.session.instrument,
            environment: payload.session.environment,
            parametersJson: paramsStr,
            isZeroTradeDay: !c,
            runId: incomingRunId,
            isSealed: shouldSealOnCreate,
            sourceOrigin: origin,
            notes: payload.session.notes?.trim() || defaultNote,
          })
          .returning()
          .get();
      } else {
        // Regla estricta de Candado sobre sesión ya existente
        const sessionRunId = session.runId ?? null;
        const isSameRun = sessionRunId === incomingRunId;

        if (!needsEnrichment) {
          if (session.isSealed) {
            throw new SessionLockError(
              `Sesión bloqueada (${payload.session.date} · ${payload.strategy.codeName} ${payload.strategy.version} · ${payload.account.name}): la sesión ya está sellada (${session.sourceOrigin || 'existente'}). Elimínala en Cargas para volver a cargarla.`
            );
          }

          if (!isSameRun) {
            throw new SessionLockError(
              `Sesión bloqueada por RunId distinto (${payload.session.date} · ${payload.strategy.codeName} ${payload.strategy.version} · ${payload.account.name}): abierta con RunId "${sessionRunId ?? 'ninguno'}", pero llegó "${incomingRunId ?? 'ninguno'}". Elimina la sesión en Cargas si deseas reemplazarla.`
            );
          }
        }

        // Si pasa el candado (mismo RunId y abierta), actualizar estado de sesión si corresponde
        const updates: Partial<typeof sessions.$inferInsert> = {};
        if (c && session.isZeroTradeDay) {
          updates.isZeroTradeDay = false;
        }
        if (payload.session.sealSession && !session.isSealed) {
          updates.isSealed = true;
        }
        if (!c && payload.session.isZeroTradeDay && !session.isSealed) {
          updates.isSealed = true;
        }
        if (!session.notes && payload.session.notes?.trim()) {
          updates.notes = payload.session.notes.trim();
        }
        if (!session.sourceOrigin) {
          updates.sourceOrigin = origin;
        }

        if (Object.keys(updates).length > 0) {
          session = tx
            .update(sessions)
            .set(updates)
            .where(eq(sessions.id, session.id))
            .returning()
            .get();
        }
      }

      if (!c) {
        const existingCountRow = tx
          .select({ count: sql<number>`count(*)` })
          .from(campaigns)
          .where(eq(campaigns.sessionId, session.id))
          .get();
        const existingCount = Number(existingCountRow?.count ?? 0);

        if (payload.session.sealSession) {
          // Asegurar isZeroTradeDay coherente con si hubo o no campañas en la sesión
          if (existingCount > 0 && session.isZeroTradeDay) {
            tx.update(sessions)
              .set({ isZeroTradeDay: false, isSealed: true })
              .where(eq(sessions.id, session.id))
              .run();
          }
          return {
            status: 'session_sealed',
            sessionId: session.id,
          };
        }

        return {
          status: 'zero_trade_recorded',
          sessionId: session.id,
        };
      }

      // 4. Idempotencia de Campaña por externalUid (enriquecimiento o retry dentro del mismo RunId)
      if (existingCamp) {
        normalizedEntryTime = existingCamp.entryTime;
        computedNetPnl = existingCamp.netPnl;
        legsCount = c.legs.length;

        if (needsEnrichment) {
          tx.update(campaigns)
            .set({
              telemetryJson:
                !existingCamp.telemetryJson && c.telemetry
                  ? JSON.stringify(c.telemetry)
                  : existingCamp.telemetryJson,
              rawLog:
                (!existingCamp.rawLog || !existingCamp.rawLog.trim()) &&
                c.rawLog?.trim()
                  ? c.rawLog
                  : existingCamp.rawLog,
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
      normalizedEntryTime = normalizedEntry;
      computedNetPnl = roundedNet;
      legsCount = c.legs.length;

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

    // Registrar éxito en ingest_logs fuera de la transacción de negocio
    const transportSuffix = payload.session.transportNote?.trim()
      ? ` · ${payload.session.transportNote.trim()}`
      : '';

    let description = '';
    if (result.status === 'created') {
      description = `Aceptado · Campaña #${result.campaignId} (${legsCount} patas)${
        payload.session.sealSession ? ' · Sesión sellada' : ''
      }${transportSuffix}`;
    } else if (result.status === 'enriched') {
      description = `Aceptado (Enriquecido) · Campaña #${result.campaignId}${transportSuffix}`;
    } else if (result.status === 'skipped') {
      description = `Aceptado (Ya registrada) · Campaña #${result.campaignId}${transportSuffix}`;
    } else if (result.status === 'session_sealed') {
      description = `Aceptado · Sesión sellada (${incomingRunId ?? 'sin RunId'})${transportSuffix}`;
    } else {
      description = `Aceptado · Día $0.00${transportSuffix}`;
    }

    const pnlFmt = `${computedNetPnl >= 0 ? '+' : '-'}$${Math.abs(
      computedNetPnl
    ).toFixed(2)}`;
    const summaryText = payload.campaign
      ? `${payload.campaign.setupName} ${payload.campaign.direction} · ${pnlFmt}`
      : payload.session.isZeroTradeDay
        ? '$0.00'
        : 'Sellado RTH';

    recordIngestLog({
      tradeTime: normalizedEntryTime ?? payload.session.date,
      sessionDate: payload.session.date,
      strategyVersion: `${payload.strategy.codeName} ${payload.strategy.version}`,
      accountName: payload.account.name,
      origin,
      status: 'CARGADO',
      description,
      sourceRef:
        options.sourceRef ||
        incomingRunId ||
        result.externalUid ||
        null,
      summaryText,
    });

    return result;
  } catch (error) {
    if (!options.skipErrorLog) {
      const errorMsg = formatErrorForLog(error);
      const transportSuffix = meta.transportNote
        ? ` · ${meta.transportNote}`
        : '';

      recordIngestLog({
        tradeTime: meta.tradeTime ?? meta.sessionDate,
        sessionDate: meta.sessionDate,
        strategyVersion: meta.strategyVersion,
        accountName: meta.accountName,
        origin,
        status: 'FAIL',
        description: `${errorMsg}${transportSuffix}`,
        sourceRef:
          options.sourceRef || meta.runId || meta.externalUid || null,
        summaryText: meta.summaryText,
      });
    }
    throw error;
  }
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
 * Procesa todos los archivos .json colocados en <DATA_DIR>/inbox/:
 * - Elimina el .json si fue aceptado (evitando acumular duplicados locales).
 * - Mueve los inválidos/rechazados a inbox/failed/ con su .error.txt y fila FAIL en ingest_logs.
 */
export function processInboxDirectory(): InboxProcessSummary {
  ensureDataDirectories();
  const inboxDir = getInboxDir();
  const failedDir = getInboxFailedDir();

  const files = listPendingInboxFiles();
  const details: InboxProcessSummary['details'] = [];
  let processed = 0;
  let failed = 0;

  for (const fileName of files) {
    const fullPath = path.join(inboxDir, fileName);
    let parsedJson: unknown = null;

    try {
      const rawText = fs.readFileSync(fullPath, 'utf8');
      parsedJson = JSON.parse(rawText);
      const result = ingestTelemetryPayload(parsedJson, {
        origin: 'NT8_INBOX',
        sourceRef: fileName,
        skipErrorLog: true,
      });
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      processed += 1;
      details.push({
        fileName,
        outcome: 'processed',
        status: result.status,
      });
    } catch (err) {
      const errorMsg = formatErrorForLog(err);
      const movedFailed = moveFileSafe(fullPath, failedDir, fileName);
      const failedRelRef = `inbox/failed/${path.basename(movedFailed)}`;
      fs.writeFileSync(`${movedFailed}.error.txt`, errorMsg, 'utf8');

      const meta = extractMetadataFromRawPayload(parsedJson);
      const transportSuffix = meta.transportNote
        ? ` · ${meta.transportNote}`
        : '';

      recordIngestLog({
        tradeTime: meta.tradeTime ?? meta.sessionDate,
        sessionDate: meta.sessionDate,
        strategyVersion: meta.strategyVersion,
        accountName: meta.accountName,
        origin: 'NT8_INBOX',
        status: 'FAIL',
        description: `${errorMsg}${transportSuffix}`,
        sourceRef: failedRelRef,
        summaryText: meta.summaryText,
      });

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

/**
 * Sincroniza los archivos pendientes de inbox/ una sola vez al arrancar el servidor.
 * Si no hay archivos .json pendientes, retorna null sin realizar trabajo extra.
 */
export function syncInboxOnStartup(): InboxProcessSummary | null {
  const pending = listPendingInboxFiles();
  if (pending.length === 0) {
    return null;
  }
  const summary = processInboxDirectory();
  console.log(
    `[StartupInbox] ${summary.pendingFound} archivo(s) encontrado(s) en inbox/: ${summary.processed} procesado(s), ${summary.failed} fallido(s).`
  );
  return summary;
}
