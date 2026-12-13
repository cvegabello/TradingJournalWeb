import { and, desc, eq, gte, lt, like, or, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  ingestLogs,
  type IngestLogStatus,
  type SourceOrigin,
} from '@/db/schema';
import { getBackupConfig } from './backup-service';

export interface RecordIngestLogInput {
  loadedAt?: string;
  tradeTime?: string | null;
  sessionDate?: string | null;
  strategyVersion?: string | null;
  accountName?: string | null;
  origin: SourceOrigin;
  status: IngestLogStatus;
  description: string;
  sourceRef?: string | null;
  summaryText?: string | null;
}

export interface IngestLogFilter {
  status?: IngestLogStatus;
  origin?: SourceOrigin;
  strategy?: string;
  account?: string;
  search?: string;
  limit?: number;
}

export interface IngestLogRow {
  id: number;
  loadedAt: string;
  tradeTime: string;
  sessionDate: string | null;
  strategyVersion: string;
  accountName: string;
  origin: SourceOrigin;
  status: IngestLogStatus;
  description: string;
  sourceRef: string | null;
  summaryText: string | null;
}

const globalForLogs = globalThis as unknown as {
  __lastIngestLogPurgeAt?: number;
};

/**
 * Extrae metadatos defensivamente incluso cuando un payload JSON viene parcial o corrupto.
 */
export function extractMetadataFromRawPayload(raw: unknown): {
  strategyVersion: string;
  accountName: string;
  sessionDate: string | null;
  tradeTime: string | null;
  runId: string | null;
  externalUid: string | null;
  transportNote: string | null;
  summaryText: string | null;
} {
  if (!raw || typeof raw !== 'object') {
    return {
      strategyVersion: 'Desconocida',
      accountName: 'Desconocida',
      sessionDate: null,
      tradeTime: null,
      runId: null,
      externalUid: null,
      transportNote: null,
      summaryText: null,
    };
  }

  const obj = raw as Record<string, unknown>;
  const account =
    obj.account && typeof obj.account === 'object'
      ? (obj.account as Record<string, unknown>)
      : null;
  const strategy =
    obj.strategy && typeof obj.strategy === 'object'
      ? (obj.strategy as Record<string, unknown>)
      : null;
  const session =
    obj.session && typeof obj.session === 'object'
      ? (obj.session as Record<string, unknown>)
      : null;
  const campaign =
    obj.campaign && typeof obj.campaign === 'object'
      ? (obj.campaign as Record<string, unknown>)
      : null;

  const code =
    typeof strategy?.codeName === 'string' && strategy.codeName.trim()
      ? strategy.codeName.trim()
      : null;
  const ver =
    typeof strategy?.version === 'string' && strategy.version.trim()
      ? strategy.version.trim()
      : null;

  const strategyVersion =
    code && ver
      ? `${code} ${ver}`
      : code
        ? code
        : 'Desconocida';

  const accountName =
    typeof account?.name === 'string' && account.name.trim()
      ? account.name.trim()
      : 'Desconocida';

  const sessionDate =
    typeof session?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(session.date)
      ? session.date
      : null;

  const entryTime =
    typeof campaign?.entryTime === 'string' && campaign.entryTime.trim()
      ? campaign.entryTime.trim()
      : null;

  const runId =
    typeof session?.runId === 'string' && session.runId.trim()
      ? session.runId.trim()
      : null;

  const externalUid =
    typeof campaign?.externalUid === 'string' && campaign.externalUid.trim()
      ? campaign.externalUid.trim()
      : null;

  const transportNote =
    typeof session?.transportNote === 'string' && session.transportNote.trim()
      ? session.transportNote.trim()
      : null;

  let summaryText: string | null = null;
  if (campaign) {
    const setup =
      typeof campaign.setupName === 'string' && campaign.setupName.trim()
        ? campaign.setupName.trim()
        : '';
    const dir =
      typeof campaign.direction === 'string' && campaign.direction.trim()
        ? campaign.direction.trim()
        : '';
    const legs = Array.isArray(campaign.legs) ? campaign.legs : [];
    let pnlSum = 0;
    let hasNumericPnl = false;
    for (const l of legs) {
      if (l && typeof l === 'object' && typeof (l as Record<string, unknown>).netPnl === 'number') {
        pnlSum += (l as Record<string, number>).netPnl;
        hasNumericPnl = true;
      }
    }
    if (setup || dir) {
      const pnlFmt = hasNumericPnl
        ? ` · ${pnlSum >= 0 ? '+' : '-'}$${Math.abs(pnlSum).toFixed(2)}`
        : '';
      summaryText = `${setup} ${dir}${pnlFmt}`.trim();
    }
  } else if (session?.isZeroTradeDay === true) {
    summaryText = '$0.00';
  } else if (session?.sealSession === true) {
    summaryText = 'Cierre / Sellado';
  }

  return {
    strategyVersion,
    accountName,
    sessionDate,
    tradeTime: entryTime ?? sessionDate,
    runId,
    externalUid,
    transportNote,
    summaryText,
  };
}

/**
 * Ejecuta purga automática de logs antiguos como máximo una vez por hora.
 */
export function maybeAutoPurgeIngestLogs(): void {
  const nowMs = Date.now();
  const lastRun = globalForLogs.__lastIngestLogPurgeAt ?? 0;
  if (nowMs - lastRun < 60 * 60 * 1000) return;

  globalForLogs.__lastIngestLogPurgeAt = nowMs;
  try {
    purgeExpiredIngestLogs();
  } catch {
    // No interrumpir flujo principal si falla purga en segundo plano
  }
}

/**
 * Graba siempre una fila en `ingest_logs` de forma segura fuera de la transacción de negocio.
 */
export function recordIngestLog(input: RecordIngestLogInput): void {
  maybeAutoPurgeIngestLogs();

  const loadedAt = input.loadedAt || new Date().toISOString();
  const tradeTime =
    (input.tradeTime && input.tradeTime.trim()) ||
    (input.sessionDate && input.sessionDate.trim()) ||
    loadedAt;

  try {
    db.insert(ingestLogs)
      .values({
        loadedAt,
        tradeTime,
        sessionDate: input.sessionDate || null,
        strategyVersion:
          (input.strategyVersion && input.strategyVersion.trim()) ||
          'Desconocida',
        accountName:
          (input.accountName && input.accountName.trim()) || 'Desconocida',
        origin: input.origin,
        status: input.status,
        description: input.description,
        sourceRef: input.sourceRef || null,
        summaryText: input.summaryText || null,
      })
      .run();
  } catch (err) {
    console.error('[IngestLogs] Error grabando log de ingesta:', err);
  }
}

/**
 * Elimina registros de `ingest_logs` más antiguos que `retentionDays` (por defecto 15 días).
 */
export function purgeExpiredIngestLogs(retentionDaysOverride?: number): {
  deletedCount: number;
  retentionDays: number;
  cutoffIso: string;
} {
  const config = getBackupConfig();
  const retentionDays =
    typeof retentionDaysOverride === 'number' && retentionDaysOverride >= 1
      ? Math.round(retentionDaysOverride)
      : config.logRetentionDays || 15;

  const cutoffIso = new Date(
    Date.now() - retentionDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const result = db
    .delete(ingestLogs)
    .where(lt(ingestLogs.loadedAt, cutoffIso))
    .run();

  return {
    deletedCount: Number(result.changes ?? 0),
    retentionDays,
    cutoffIso,
  };
}

export function countRecentIngestFailures24h(): number {
  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(ingestLogs)
    .where(
      and(
        eq(ingestLogs.status, 'FAIL'),
        gte(ingestLogs.loadedAt, sinceIso)
      )
    )
    .get();
  return Number(row?.count ?? 0);
}

export function listIngestLogs(filters: IngestLogFilter = {}): {
  logs: IngestLogRow[];
  recentFailures24h: number;
  totalCount: number;
  retentionDays: number;
  strategies: string[];
  accounts: string[];
} {
  maybeAutoPurgeIngestLogs();

  const conditions = [];
  if (filters.status) {
    conditions.push(eq(ingestLogs.status, filters.status));
  }
  if (filters.origin) {
    conditions.push(eq(ingestLogs.origin, filters.origin));
  }
  if (filters.strategy && filters.strategy.trim()) {
    conditions.push(
      like(ingestLogs.strategyVersion, `%${filters.strategy.trim()}%`)
    );
  }
  if (filters.account && filters.account.trim()) {
    conditions.push(eq(ingestLogs.accountName, filters.account.trim()));
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push(
      or(
        like(ingestLogs.description, q),
        like(ingestLogs.sourceRef, q),
        like(ingestLogs.summaryText, q),
        like(ingestLogs.strategyVersion, q),
        like(ingestLogs.accountName, q)
      )!
    );
  }

  const limit = Math.min(1000, Math.max(10, filters.limit ?? 300));
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const logs = db
    .select()
    .from(ingestLogs)
    .where(whereClause)
    .orderBy(desc(ingestLogs.loadedAt), desc(ingestLogs.id))
    .limit(limit)
    .all();

  const totalRow = db
    .select({ count: sql<number>`count(*)` })
    .from(ingestLogs)
    .get();

  const distinctStrats = db
    .selectDistinct({ strategyVersion: ingestLogs.strategyVersion })
    .from(ingestLogs)
    .all()
    .map((r) => r.strategyVersion)
    .filter((s) => Boolean(s) && s !== 'Desconocida')
    .sort();

  const distinctAccs = db
    .selectDistinct({ accountName: ingestLogs.accountName })
    .from(ingestLogs)
    .all()
    .map((r) => r.accountName)
    .filter((a) => Boolean(a) && a !== 'Desconocida')
    .sort();

  const config = getBackupConfig();

  return {
    logs,
    recentFailures24h: countRecentIngestFailures24h(),
    totalCount: Number(totalRow?.count ?? 0),
    retentionDays: config.logRetentionDays || 15,
    strategies: distinctStrats,
    accounts: distinctAccs,
  };
}
