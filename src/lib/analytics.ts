import { and, asc, eq, gte, lte, type SQL } from 'drizzle-orm';

import { db } from '@/db';
import {
  accounts,
  attachments,
  campaigns,
  sessions,
  strategies,
  strategyVersions,
  tradeLegs,
  type TradeDirection,
  type TradingEnvironment,
} from '@/db/schema';
import { round2 } from './nt8-parser';

export interface AnalyticsFilters {
  dateFrom?: string;
  dateTo?: string;
  accountId?: number;
  strategyId?: number;
  strategyVersionId?: number;
  instrument?: string;
  direction?: TradeDirection;
  setupName?: string;
  exitName?: string;
  tag?: string;
  searchText?: string;
  hourFrom?: number;
  hourTo?: number;
}

export interface AnalyticsLegRow {
  id: number;
  campaignId: number;
  entryName: string;
  exitName: string;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  entryTime: string;
  exitTime: string;
  netPnl: number;
  commission: number;
  bars: number;
  mae: number;
  mfe: number;
}

export interface AnalyticsCampaignRow {
  id: number;
  sessionId: number;
  externalUid: string;
  sessionDate: string;
  instrument: string;
  environment: TradingEnvironment;
  accountId: number;
  accountName: string;
  strategyId: number;
  strategyCode: string;
  strategyDisplayName: string;
  strategyVersionId: number;
  versionTag: string;
  setupName: string;
  direction: TradeDirection;
  entryTime: string;
  exitTime: string;
  hourBucket: number;
  totalQty: number;
  grossPnl: number;
  commission: number;
  netPnl: number;
  maeMax: number;
  mfeMax: number;
  hasRawLog: boolean;
  hasNotes: boolean;
  tagsCount: number;
  tags: string[];
  attachmentsCount: number;
  legs: AnalyticsLegRow[];
}

export interface DashboardKpis {
  netPnl: number;
  grossPnl: number;
  totalCommission: number;
  totalCampaigns: number;
  totalLegs: number;
  winningCampaigns: number;
  losingCampaigns: number;
  breakevenCampaigns: number;
  winRate: number;
  profitFactor: number | null; // null cuando no hay pérdidas pero sí ganancias (∞) o sin datos
  profitFactorLabel: string;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
  maxDrawdown: number;
  activeDays: number;
  zeroTradeDays: number;
  totalTrackedDays: number;
  avgPnlPerActiveDay: number;
  avgPnlPerTrackedDay: number;
}

export interface EquityPoint {
  index: number;
  label: string;
  sessionDate: string;
  entryTime: string;
  setupName: string;
  tradePnl: number;
  equity: number;
  drawdown: number;
}

export interface DailyPnlPoint {
  date: string;
  netPnl: number;
  campaigns: number;
  isZeroTradeOnly: boolean;
}

export interface HourlyPnlPoint {
  hour: number;
  label: string;
  netPnl: number;
  campaigns: number;
  winRate: number;
}

export interface ExitPnlPoint {
  exitName: string;
  netPnl: number;
  legsCount: number;
  winRate: number;
}

export interface CubeGroupRow {
  key: string;
  label: string;
  subLabel?: string;
  count: number;
  wins: number;
  winRate: number;
  profitFactorLabel: string;
  netPnl: number;
  commission: number;
  maeMax: number;
  mfeMax: number;
  isZeroTradeDay?: boolean;
  // Metadatos opcionales cuando la dimensión es Por Fecha (nivel Sesión)
  sessionId?: number;
  accountName?: string;
  accountType?: string;
  environment?: TradingEnvironment;
  strategyCode?: string;
  versionTag?: string;
  instrument?: string;
  attachmentsCount?: number;
  hasNotes?: boolean;
  missingStrategies?: string[];
}

export interface AuditIncompleteDate {
  sessionDate: string;
  presentStrategies: string[];
  missingStrategies: string[];
}

export interface AnalyticsFilterOptions {
  accounts: Array<{ id: number; name: string; accountType: string }>;
  strategies: Array<{
    id: number;
    codeName: string;
    displayName: string;
    versions: Array<{ id: number; versionTag: string; isActive: boolean }>;
  }>;
  instruments: string[];
  setups: string[];
  exitNames: string[];
  tags: string[];
}

export type TimeGranularity =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'semiannual'
  | 'yearly';

export interface TimePeriodRow extends CubeGroupRow {
  activeDays: number;
  zeroTradeDays: number;
  children: CubeGroupRow[];
}

export interface ComparativeEquityPoint {
  index: number;
  label: string;
  sessionDate: string;
  entryTime: string;
  strategyCode: string;
  setupName: string;
  tradePnl: number;
  Combinado: number;
  [strategyCode: string]: number | string;
}

export interface ComparativeEquityData {
  strategies: string[];
  points: ComparativeEquityPoint[];
}

export interface AnalyticsDashboardResponse {
  kpis: DashboardKpis;
  charts: {
    equityCurve: EquityPoint[];
    comparativeEquity: ComparativeEquityData;
    dailyPnl: DailyPnlPoint[];
    hourlyPnl: HourlyPnlPoint[];
    exitPnl: ExitPnlPoint[];
  };
  campaigns: AnalyticsCampaignRow[];
  cubes: {
    byDate: CubeGroupRow[];
    timePeriods: {
      weekly: TimePeriodRow[];
      monthly: TimePeriodRow[];
      quarterly: TimePeriodRow[];
      semiannual: TimePeriodRow[];
      yearly: TimePeriodRow[];
    };
    byStrategyVersion: CubeGroupRow[];
    byExitName: CubeGroupRow[];
    byHourBlock: CubeGroupRow[];
    byTag: CubeGroupRow[];
  };
  filterOptions: AnalyticsFilterOptions;
  auditIncompleteDates: AuditIncompleteDate[];
}

const MONTHS_ES_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const MONTHS_ES_FULL = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function formatShortUtcDate(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = MONTHS_ES_SHORT[d.getUTCMonth()] ?? '';
  return `${day} ${month}`;
}

function getTimeBucketMeta(
  dateStr: string,
  granularity: Exclude<TimeGranularity, 'daily'>
): { key: string; label: string; sortKey: string } {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return { key: dateStr, label: dateStr, sortKey: dateStr };
  }
  const year = Number(match[1]);
  const month = Number(match[2]); // 1..12
  const day = Number(match[3]);

  if (granularity === 'yearly') {
    return {
      key: String(year),
      label: String(year),
      sortKey: String(year),
    };
  }

  if (granularity === 'semiannual') {
    const sem = month <= 6 ? 1 : 2;
    const rangeLabel = sem === 1 ? 'Ene–Jun' : 'Jul–Dic';
    return {
      key: `${year}-S${sem}`,
      label: `${year}-S${sem} (${rangeLabel})`,
      sortKey: `${year}-S${sem}`,
    };
  }

  if (granularity === 'quarterly') {
    const quarter = Math.ceil(month / 3);
    const ranges = ['Ene–Mar', 'Abr–Jun', 'Jul–Sep', 'Oct–Dic'];
    return {
      key: `${year}-Q${quarter}`,
      label: `${year}-Q${quarter} (${ranges[quarter - 1]})`,
      sortKey: `${year}-Q${quarter}`,
    };
  }

  if (granularity === 'monthly') {
    const mm = String(month).padStart(2, '0');
    const monthName = MONTHS_ES_FULL[month - 1] ?? mm;
    return {
      key: `${year}-${mm}`,
      label: `${year}-${mm} · ${monthName}`,
      sortKey: `${year}-${mm}`,
    };
  }

  // Semanal ISO (Lunes a Domingo en UTC)
  const utc = new Date(Date.UTC(year, month - 1, day));
  const dayNum = utc.getUTCDay() || 7; // 1=Lun..7=Dom
  const thursday = new Date(utc);
  thursday.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const isoYear = thursday.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(
    ((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7
  );

  const monday = new Date(utc);
  monday.setUTCDate(utc.getUTCDate() - (dayNum - 1));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const wkStr = String(weekNo).padStart(2, '0');
  return {
    key: `${isoYear}-W${wkStr}`,
    label: `Sem ${wkStr} · ${formatShortUtcDate(monday)} – ${formatShortUtcDate(
      sunday
    )} ${isoYear}`,
    sortKey: `${isoYear}-W${wkStr}`,
  };
}

function buildTimePeriodRows(
  granularity: Exclude<TimeGranularity, 'daily'>,
  filteredCampaigns: AnalyticsCampaignRow[],
  byDateRows: CubeGroupRow[]
): TimePeriodRow[] {
  const campsByBucket = new Map<string, AnalyticsCampaignRow[]>();
  const childrenByBucket = new Map<string, CubeGroupRow[]>();
  const metaByBucket = new Map<
    string,
    { key: string; label: string; sortKey: string }
  >();

  for (const camp of filteredCampaigns) {
    const meta = getTimeBucketMeta(camp.sessionDate, granularity);
    metaByBucket.set(meta.key, meta);
    const list = campsByBucket.get(meta.key) ?? [];
    list.push(camp);
    campsByBucket.set(meta.key, list);
  }

  for (const dayRow of byDateRows) {
    const meta = getTimeBucketMeta(dayRow.label, granularity);
    metaByBucket.set(meta.key, meta);
    const list = childrenByBucket.get(meta.key) ?? [];
    list.push(dayRow);
    childrenByBucket.set(meta.key, list);
  }

  const rows: TimePeriodRow[] = Array.from(metaByBucket.entries())
    .sort(([, a], [, b]) => b.sortKey.localeCompare(a.sortKey))
    .map(([key, meta]) => {
      const bucketCamps = campsByBucket.get(key) ?? [];
      const bucketChildren = childrenByBucket.get(key) ?? [];
      const activeDates = new Set(bucketCamps.map((c) => c.sessionDate));
      const zeroTradeDays = bucketChildren.filter((c) => c.isZeroTradeDay).length;

      if (bucketCamps.length === 0) {
        return {
          key,
          label: meta.label,
          subLabel: `${zeroTradeDays} día(s) $0.00`,
          count: 0,
          wins: 0,
          winRate: 0,
          profitFactorLabel: 'N/A',
          netPnl: 0,
          commission: 0,
          maeMax: 0,
          mfeMax: 0,
          isZeroTradeDay: true,
          activeDays: 0,
          zeroTradeDays,
          children: bucketChildren,
        };
      }

      const stats = buildGroupStats(
        key,
        meta.label,
        bucketCamps.map((c) => ({
          netPnl: c.netPnl,
          commission: c.commission,
          mae: c.maeMax,
          mfe: c.mfeMax,
        }))
      );

      return {
        ...stats,
        activeDays: activeDates.size,
        zeroTradeDays,
        children: bucketChildren,
      };
    });

  return rows;
}

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').toLowerCase();
}

export function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string') {
        const clean = normalizeTag(item);
        if (clean) seen.add(clean);
      }
    }
    return Array.from(seen);
  } catch {
    return [];
  }
}

function extractHourFromIso(iso: string): number {
  const match = iso.match(/[T\s](\d{2}):/);
  if (!match) return 0;
  return Number.parseInt(match[1], 10) || 0;
}

function formatHourBlock(hour: number): string {
  const start = `${String(hour).padStart(2, '0')}:00`;
  const end = `${String((hour + 1) % 24).padStart(2, '0')}:00`;
  return `${start}–${end}`;
}

function formatProfitFactor(
  grossWins: number,
  grossLossesAbs: number
): { value: number | null; label: string } {
  if (grossWins === 0 && grossLossesAbs === 0) {
    return { value: null, label: 'N/A' };
  }
  if (grossLossesAbs === 0) {
    return { value: null, label: '∞' };
  }
  const pf = round2(grossWins / grossLossesAbs);
  return { value: pf, label: pf.toFixed(2) };
}

function buildGroupStats(
  key: string,
  label: string,
  items: Array<{
    netPnl: number;
    commission: number;
    mae: number;
    mfe: number;
  }>,
  subLabel?: string,
  isZeroTradeDay = false
): CubeGroupRow {
  const count = items.length;
  let netPnl = 0;
  let commission = 0;
  let wins = 0;
  let sumWins = 0;
  let sumLossesAbs = 0;
  let maeMax = 0;
  let mfeMax = 0;

  for (const item of items) {
    netPnl += item.netPnl;
    commission += item.commission;
    if (item.netPnl > 0) {
      wins += 1;
      sumWins += item.netPnl;
    } else if (item.netPnl < 0) {
      sumLossesAbs += Math.abs(item.netPnl);
    }
    if (item.mae > maeMax) maeMax = item.mae;
    if (item.mfe > mfeMax) mfeMax = item.mfe;
  }

  const pf = formatProfitFactor(sumWins, sumLossesAbs);
  return {
    key,
    label,
    subLabel,
    count,
    wins,
    winRate: count > 0 ? round2((wins / count) * 100) : 0,
    profitFactorLabel: pf.label,
    netPnl: round2(netPnl),
    commission: round2(commission),
    maeMax: round2(maeMax),
    mfeMax: round2(mfeMax),
    isZeroTradeDay,
  };
}

export function getAnalyticsFilterOptions(): AnalyticsFilterOptions {
  const accountRows = db
    .select({
      id: accounts.id,
      name: accounts.name,
      accountType: accounts.accountType,
    })
    .from(accounts)
    .where(eq(accounts.traderId, 'default'))
    .orderBy(asc(accounts.name))
    .all();

  const strategyRows = db
    .select({
      id: strategies.id,
      codeName: strategies.codeName,
      displayName: strategies.displayName,
    })
    .from(strategies)
    .where(eq(strategies.traderId, 'default'))
    .orderBy(asc(strategies.codeName))
    .all();

  const versionRows = db
    .select({
      id: strategyVersions.id,
      strategyId: strategyVersions.strategyId,
      versionTag: strategyVersions.versionTag,
      isActive: strategyVersions.isActive,
    })
    .from(strategyVersions)
    .orderBy(asc(strategyVersions.versionTag))
    .all();

  const versionsMap = new Map<
    number,
    Array<{ id: number; versionTag: string; isActive: boolean }>
  >();
  for (const v of versionRows) {
    const list = versionsMap.get(v.strategyId) ?? [];
    list.push({ id: v.id, versionTag: v.versionTag, isActive: v.isActive });
    versionsMap.set(v.strategyId, list);
  }

  const instrumentRows = db
    .selectDistinct({ instrument: sessions.instrument })
    .from(sessions)
    .orderBy(asc(sessions.instrument))
    .all();

  const setupRows = db
    .selectDistinct({ setupName: campaigns.setupName })
    .from(campaigns)
    .orderBy(asc(campaigns.setupName))
    .all();

  const exitRows = db
    .selectDistinct({ exitName: tradeLegs.exitName })
    .from(tradeLegs)
    .orderBy(asc(tradeLegs.exitName))
    .all();

  const tagRows = db
    .select({ tagsJson: campaigns.tagsJson })
    .from(campaigns)
    .all();
  const uniqueTags = new Set<string>();
  for (const row of tagRows) {
    for (const t of parseTagsJson(row.tagsJson)) {
      uniqueTags.add(t);
    }
  }

  return {
    accounts: accountRows,
    strategies: strategyRows.map((s) => ({
      ...s,
      versions: versionsMap.get(s.id) ?? [],
    })),
    instruments: instrumentRows.map((r) => r.instrument),
    setups: setupRows.map((r) => r.setupName),
    exitNames: exitRows.map((r) => r.exitName),
    tags: Array.from(uniqueTags).sort(),
  };
}

export function queryAnalyticsDashboard(
  filters: AnalyticsFilters = {}
): AnalyticsDashboardResponse {
  // 1. Condiciones a nivel de sesión (aplican tanto a campañas como a días $0.00)
  const sessionConditions: SQL[] = [];
  if (filters.dateFrom) {
    sessionConditions.push(gte(sessions.sessionDate, filters.dateFrom));
  }
  if (filters.dateTo) {
    sessionConditions.push(lte(sessions.sessionDate, filters.dateTo));
  }
  if (filters.accountId) {
    sessionConditions.push(eq(sessions.accountId, filters.accountId));
  }
  if (filters.strategyId) {
    sessionConditions.push(eq(strategies.id, filters.strategyId));
  }
  if (filters.strategyVersionId) {
    sessionConditions.push(
      eq(sessions.strategyVersionId, filters.strategyVersionId)
    );
  }
  if (filters.instrument) {
    sessionConditions.push(eq(sessions.instrument, filters.instrument));
  }

  // Sesiones completas que cumplen los filtros de sesión (para días $0.00 y metadatos de sesión)
  const matchingSessions = db
    .select({
      id: sessions.id,
      sessionDate: sessions.sessionDate,
      instrument: sessions.instrument,
      environment: sessions.environment,
      isZeroTradeDay: sessions.isZeroTradeDay,
      notes: sessions.notes,
      accountName: accounts.name,
      accountType: accounts.accountType,
      strategyCode: strategies.codeName,
      versionTag: strategyVersions.versionTag,
    })
    .from(sessions)
    .innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .innerJoin(
      strategyVersions,
      eq(sessions.strategyVersionId, strategyVersions.id)
    )
    .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
    .where(sessionConditions.length > 0 ? and(...sessionConditions) : undefined)
    .orderBy(asc(sessions.sessionDate), asc(sessions.id))
    .all();

  const zeroTradeSessions = matchingSessions.filter((s) => s.isZeroTradeDay);
  const sessionMetaMap = new Map(matchingSessions.map((s) => [s.id, s]));

  // 2. Condiciones adicionales a nivel de campaña
  const campaignConditions: SQL[] = [...sessionConditions];
  if (filters.direction) {
    campaignConditions.push(eq(campaigns.direction, filters.direction));
  }
  if (filters.setupName) {
    campaignConditions.push(eq(campaigns.setupName, filters.setupName));
  }

  const rawCampaigns = db
    .select({
      id: campaigns.id,
      sessionId: campaigns.sessionId,
      externalUid: campaigns.externalUid,
      sessionDate: sessions.sessionDate,
      instrument: sessions.instrument,
      environment: sessions.environment,
      accountId: accounts.id,
      accountName: accounts.name,
      strategyId: strategies.id,
      strategyCode: strategies.codeName,
      strategyDisplayName: strategies.displayName,
      strategyVersionId: strategyVersions.id,
      versionTag: strategyVersions.versionTag,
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
      rawLog: campaigns.rawLog,
      traderNotes: campaigns.traderNotes,
      tagsJson: campaigns.tagsJson,
    })
    .from(campaigns)
    .innerJoin(sessions, eq(campaigns.sessionId, sessions.id))
    .innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .innerJoin(
      strategyVersions,
      eq(sessions.strategyVersionId, strategyVersions.id)
    )
    .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
    .where(campaignConditions.length > 0 ? and(...campaignConditions) : undefined)
    .orderBy(asc(campaigns.entryTime), asc(campaigns.id))
    .all();

  // Cargar patas y conteo de adjuntos para las campañas resultantes
  const allLegs = db
    .select()
    .from(tradeLegs)
    .orderBy(asc(tradeLegs.entryTime), asc(tradeLegs.id))
    .all();

  const legsByCampaign = new Map<number, AnalyticsLegRow[]>();
  for (const leg of allLegs) {
    const list = legsByCampaign.get(leg.campaignId) ?? [];
    list.push({
      id: leg.id,
      campaignId: leg.campaignId,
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
    });
    legsByCampaign.set(leg.campaignId, list);
  }

  const allAttachments = db
    .select({
      campaignId: attachments.campaignId,
      sessionId: attachments.sessionId,
    })
    .from(attachments)
    .all();
  const attachmentCounts = new Map<number, number>();
  const sessionAttachmentCounts = new Map<number, number>();
  for (const att of allAttachments) {
    if (att.campaignId) {
      attachmentCounts.set(
        att.campaignId,
        (attachmentCounts.get(att.campaignId) ?? 0) + 1
      );
    }
    if (att.sessionId) {
      sessionAttachmentCounts.set(
        att.sessionId,
        (sessionAttachmentCounts.get(att.sessionId) ?? 0) + 1
      );
    }
  }

  // Filtrado por hora, motivo de salida, etiqueta y búsqueda en notas/log
  const normalizedFilterTag = filters.tag ? normalizeTag(filters.tag) : undefined;
  const searchNeedle = filters.searchText?.trim().toLowerCase() || '';
  const filteredCampaigns: AnalyticsCampaignRow[] = [];
  for (const row of rawCampaigns) {
    const hourBucket = extractHourFromIso(row.entryTime);
    if (
      filters.hourFrom !== undefined &&
      Number.isFinite(filters.hourFrom) &&
      hourBucket < filters.hourFrom
    ) {
      continue;
    }
    if (
      filters.hourTo !== undefined &&
      Number.isFinite(filters.hourTo) &&
      hourBucket > filters.hourTo
    ) {
      continue;
    }

    const campLegs = legsByCampaign.get(row.id) ?? [];
    if (
      filters.exitName &&
      !campLegs.some((leg) => leg.exitName === filters.exitName)
    ) {
      continue;
    }

    const tags = parseTagsJson(row.tagsJson);
    if (normalizedFilterTag && !tags.includes(normalizedFilterTag)) {
      continue;
    }

    if (searchNeedle) {
      const notesMatch = (row.traderNotes ?? '')
        .toLowerCase()
        .includes(searchNeedle);
      const logMatch = (row.rawLog ?? '').toLowerCase().includes(searchNeedle);
      if (!notesMatch && !logMatch) {
        continue;
      }
    }

    filteredCampaigns.push({
      id: row.id,
      sessionId: row.sessionId,
      externalUid: row.externalUid,
      sessionDate: row.sessionDate,
      instrument: row.instrument,
      environment: row.environment,
      accountId: row.accountId,
      accountName: row.accountName,
      strategyId: row.strategyId,
      strategyCode: row.strategyCode,
      strategyDisplayName: row.strategyDisplayName,
      strategyVersionId: row.strategyVersionId,
      versionTag: row.versionTag,
      setupName: row.setupName,
      direction: row.direction,
      entryTime: row.entryTime,
      exitTime: row.exitTime,
      hourBucket,
      totalQty: row.totalQty,
      grossPnl: row.grossPnl,
      commission: row.commission,
      netPnl: row.netPnl,
      maeMax: row.maeMax,
      mfeMax: row.mfeMax,
      hasRawLog: Boolean(row.rawLog && row.rawLog.trim().length > 0),
      hasNotes: Boolean(row.traderNotes && row.traderNotes.trim().length > 0),
      tagsCount: tags.length,
      tags,
      attachmentsCount: attachmentCounts.get(row.id) ?? 0,
      legs: campLegs,
    });
  }

  // 3. KPIs y Curva de Equidad + Drawdown
  let netPnl = 0;
  let grossPnl = 0;
  let totalCommission = 0;
  let totalLegs = 0;
  let winningCampaigns = 0;
  let losingCampaigns = 0;
  let breakevenCampaigns = 0;
  let sumWins = 0;
  let sumLossesAbs = 0;

  let runningEquity = 0;
  let peakEquity = 0;
  let maxDrawdown = 0;

  const equityCurve: EquityPoint[] = [];
  const activeDatesSet = new Set<string>();
  const strategyCodesInOrder = Array.from(
    new Set(filteredCampaigns.map((c) => c.strategyCode))
  ).sort();
  const runningByStrategy: Record<string, number> = {};
  for (const code of strategyCodesInOrder) {
    runningByStrategy[code] = 0;
  }
  const comparativePoints: ComparativeEquityPoint[] = [];

  filteredCampaigns.forEach((camp, idx) => {
    netPnl += camp.netPnl;
    grossPnl += camp.grossPnl;
    totalCommission += camp.commission;
    totalLegs += camp.legs.length;
    activeDatesSet.add(camp.sessionDate);

    if (camp.netPnl > 0) {
      winningCampaigns += 1;
      sumWins += camp.netPnl;
    } else if (camp.netPnl < 0) {
      losingCampaigns += 1;
      sumLossesAbs += Math.abs(camp.netPnl);
    } else {
      breakevenCampaigns += 1;
    }

    runningEquity = round2(runningEquity + camp.netPnl);
    runningByStrategy[camp.strategyCode] = round2(
      (runningByStrategy[camp.strategyCode] ?? 0) + camp.netPnl
    );

    if (runningEquity > peakEquity) {
      peakEquity = runningEquity;
    }
    const drawdown = round2(runningEquity - peakEquity); // <= 0
    if (Math.abs(drawdown) > maxDrawdown) {
      maxDrawdown = Math.abs(drawdown);
    }

    const label = `#${idx + 1} · ${camp.sessionDate}`;
    const entryTimeFormatted = camp.entryTime.replace('T', ' ');

    equityCurve.push({
      index: idx + 1,
      label,
      sessionDate: camp.sessionDate,
      entryTime: entryTimeFormatted,
      setupName: camp.setupName,
      tradePnl: camp.netPnl,
      equity: runningEquity,
      drawdown,
    });

    const compPoint: ComparativeEquityPoint = {
      index: idx + 1,
      label,
      sessionDate: camp.sessionDate,
      entryTime: entryTimeFormatted,
      strategyCode: camp.strategyCode,
      setupName: camp.setupName,
      tradePnl: camp.netPnl,
      Combinado: runningEquity,
    };
    for (const code of strategyCodesInOrder) {
      compPoint[code] = runningByStrategy[code];
    }
    comparativePoints.push(compPoint);
  });

  const totalCampaigns = filteredCampaigns.length;
  const winRate =
    totalCampaigns > 0 ? round2((winningCampaigns / totalCampaigns) * 100) : 0;
  const avgWin =
    winningCampaigns > 0 ? round2(sumWins / winningCampaigns) : 0;
  const avgLoss =
    losingCampaigns > 0 ? round2(sumLossesAbs / losingCampaigns) : 0;
  const winRateFrac = totalCampaigns > 0 ? winningCampaigns / totalCampaigns : 0;
  const lossRateFrac = totalCampaigns > 0 ? losingCampaigns / totalCampaigns : 0;
  const expectancy =
    totalCampaigns > 0
      ? round2(winRateFrac * avgWin - lossRateFrac * avgLoss)
      : 0;
  const pf = formatProfitFactor(sumWins, sumLossesAbs);

  // Días activos vs días $0.00 (un día con trades en otra estrategia no cuenta como día $0.00 puro si está en activeDatesSet, pero contamos sesiones $0.00 y fechas únicas)
  const zeroDateSet = new Set(zeroTradeSessions.map((z) => z.sessionDate));
  const trackedDateSet = new Set([...activeDatesSet, ...zeroDateSet]);
  const activeDays = activeDatesSet.size;
  const zeroTradeDays = zeroTradeSessions.length;
  const totalTrackedDays = trackedDateSet.size;

  const kpis: DashboardKpis = {
    netPnl: round2(netPnl),
    grossPnl: round2(grossPnl),
    totalCommission: round2(totalCommission),
    totalCampaigns,
    totalLegs,
    winningCampaigns,
    losingCampaigns,
    breakevenCampaigns,
    winRate,
    profitFactor: pf.value,
    profitFactorLabel: pf.label,
    avgWin,
    avgLoss,
    expectancy,
    maxDrawdown: round2(maxDrawdown),
    activeDays,
    zeroTradeDays,
    totalTrackedDays,
    avgPnlPerActiveDay: activeDays > 0 ? round2(netPnl / activeDays) : 0,
    avgPnlPerTrackedDay:
      totalTrackedDays > 0 ? round2(netPnl / totalTrackedDays) : 0,
  };

  // 4. Agrupaciones para Gráficas y Cubo Dinámico
  // 4.1 Gráfica diaria (agregada por fecha calendario)
  const campsByDate = new Map<string, AnalyticsCampaignRow[]>();
  const campsBySession = new Map<number, AnalyticsCampaignRow[]>();
  for (const camp of filteredCampaigns) {
    const list = campsByDate.get(camp.sessionDate) ?? [];
    list.push(camp);
    campsByDate.set(camp.sessionDate, list);

    const sList = campsBySession.get(camp.sessionId) ?? [];
    sList.push(camp);
    campsBySession.set(camp.sessionId, sList);
  }
  const hasTradeLevelFilter = Boolean(
    filters.direction ||
      filters.setupName ||
      filters.exitName ||
      normalizedFilterTag ||
      searchNeedle ||
      filters.hourFrom !== undefined ||
      filters.hourTo !== undefined
  );

  const allDates = new Set<string>(campsByDate.keys());
  if (!hasTradeLevelFilter) {
    for (const zs of zeroTradeSessions) {
      allDates.add(zs.sessionDate);
    }
  }

  const sortedDates = Array.from(allDates).sort();
  const dailyPnl: DailyPnlPoint[] = [];

  for (const date of sortedDates) {
    const dayCamps = campsByDate.get(date) ?? [];
    const isZeroOnly = dayCamps.length === 0;
    const dayNet = round2(dayCamps.reduce((s, c) => s + c.netPnl, 0));

    dailyPnl.push({
      date,
      netPnl: dayNet,
      campaigns: dayCamps.length,
      isZeroTradeOnly: isZeroOnly,
    });
  }

  // Vista Cubo "Por Fecha": desglosada por Sesión real (Fecha + Cuenta + Estrategia + Versión + Instrumento)
  const byDateSessionIds = new Set<number>(campsBySession.keys());
  if (!hasTradeLevelFilter) {
    for (const zs of zeroTradeSessions) {
      byDateSessionIds.add(zs.id);
    }
  }

  const hasCustomSessionNote = (rawNotes: string | null | undefined) => {
    if (!rawNotes) return false;
    const trimmed = rawNotes.trim();
    if (!trimmed) return false;
    // Ignorar etiqueta autogenerada "Archivo: ..." si no tiene texto adicional
    if (/^Archivo:\s*\S+$/i.test(trimmed)) return false;
    return true;
  };

  const byDate: CubeGroupRow[] = Array.from(byDateSessionIds)
    .map((sessionId) => {
      const meta = sessionMetaMap.get(sessionId);
      const sessCamps = campsBySession.get(sessionId) ?? [];
      const firstCamp = sessCamps[0];

      const sessionDate = meta?.sessionDate ?? firstCamp?.sessionDate ?? '';
      const accountName = meta?.accountName ?? firstCamp?.accountName ?? '';
      const accountType = meta?.accountType ?? 'SIM';
      const environment = meta?.environment ?? firstCamp?.environment ?? 'SIM';
      const strategyCode = meta?.strategyCode ?? firstCamp?.strategyCode ?? '';
      const versionTag = meta?.versionTag ?? firstCamp?.versionTag ?? '';
      const instrument = meta?.instrument ?? firstCamp?.instrument ?? '';
      const attCount = sessionAttachmentCounts.get(sessionId) ?? 0;
      const hasNotes = hasCustomSessionNote(meta?.notes);

      if (sessCamps.length === 0) {
        return {
          key: `session-${sessionId}`,
          label: sessionDate,
          subLabel: 'Día $0.00 (Sin trades)',
          count: 0,
          wins: 0,
          winRate: 0,
          profitFactorLabel: 'N/A',
          netPnl: 0,
          commission: 0,
          maeMax: 0,
          mfeMax: 0,
          isZeroTradeDay: true,
          sessionId,
          accountName,
          accountType,
          environment,
          strategyCode,
          versionTag,
          instrument,
          attachmentsCount: attCount,
          hasNotes,
        };
      }

      const stats = buildGroupStats(
        `session-${sessionId}`,
        sessionDate,
        sessCamps.map((c) => ({
          netPnl: c.netPnl,
          commission: c.commission,
          mae: c.maeMax,
          mfe: c.mfeMax,
        }))
      );

      return {
        ...stats,
        sessionId,
        accountName,
        accountType,
        environment,
        strategyCode,
        versionTag,
        instrument,
        attachmentsCount: attCount,
        hasNotes,
      };
    })
    .sort((a, b) => {
      if (a.label !== b.label) return b.label.localeCompare(a.label);
      if ((a.accountName ?? '') !== (b.accountName ?? '')) {
        return (a.accountName ?? '').localeCompare(b.accountName ?? '');
      }
      return (a.strategyCode ?? '').localeCompare(b.strategyCode ?? '');
    });

  // 4.2 Por Estrategia + Versión
  const campsByStratVer = new Map<string, AnalyticsCampaignRow[]>();
  for (const camp of filteredCampaigns) {
    const k = `${camp.strategyCode}|${camp.versionTag}`;
    const list = campsByStratVer.get(k) ?? [];
    list.push(camp);
    campsByStratVer.set(k, list);
  }
  const byStrategyVersion: CubeGroupRow[] = Array.from(
    campsByStratVer.entries()
  )
    .map(([key, list]) =>
      buildGroupStats(
        key,
        `${list[0].strategyCode} (${list[0].versionTag})`,
        list.map((c) => ({
          netPnl: c.netPnl,
          commission: c.commission,
          mae: c.maeMax,
          mfe: c.mfeMax,
        })),
        list[0].strategyDisplayName
      )
    )
    .sort((a, b) => b.netPnl - a.netPnl);

  // 4.3 Por Hora del Día
  const campsByHour = new Map<number, AnalyticsCampaignRow[]>();
  for (const camp of filteredCampaigns) {
    const list = campsByHour.get(camp.hourBucket) ?? [];
    list.push(camp);
    campsByHour.set(camp.hourBucket, list);
  }
  const sortedHours = Array.from(campsByHour.keys()).sort((a, b) => a - b);
  const hourlyPnl: HourlyPnlPoint[] = [];
  const byHourBlock: CubeGroupRow[] = [];

  for (const hour of sortedHours) {
    const list = campsByHour.get(hour) ?? [];
    const stats = buildGroupStats(
      String(hour),
      formatHourBlock(hour),
      list.map((c) => ({
        netPnl: c.netPnl,
        commission: c.commission,
        mae: c.maeMax,
        mfe: c.mfeMax,
      }))
    );
    hourlyPnl.push({
      hour,
      label: formatHourBlock(hour),
      netPnl: stats.netPnl,
      campaigns: stats.count,
      winRate: stats.winRate,
    });
    byHourBlock.push(stats);
  }

  // 4.4 Por Motivo de Salida (Nivel Patas)
  const legsByExit = new Map<string, AnalyticsLegRow[]>();
  for (const camp of filteredCampaigns) {
    for (const leg of camp.legs) {
      if (filters.exitName && leg.exitName !== filters.exitName) continue;
      const list = legsByExit.get(leg.exitName) ?? [];
      list.push(leg);
      legsByExit.set(leg.exitName, list);
    }
  }
  const byExitName: CubeGroupRow[] = Array.from(legsByExit.entries())
    .map(([exitName, list]) =>
      buildGroupStats(
        exitName,
        exitName,
        list.map((l) => ({
          netPnl: l.netPnl,
          commission: l.commission,
          mae: l.mae,
          mfe: l.mfe,
        }))
      )
    )
    .sort((a, b) => b.netPnl - a.netPnl);

  const exitPnl: ExitPnlPoint[] = byExitName.map((row) => ({
    exitName: row.label,
    netPnl: row.netPnl,
    legsCount: row.count,
    winRate: row.winRate,
  }));

  // 4.5 Por Etiqueta (Tag) — una campaña multi-tag participa en cada uno de sus tags (salvo filtro explícito de etiqueta)
  const campsByTag = new Map<string, AnalyticsCampaignRow[]>();
  const untaggedCamps: AnalyticsCampaignRow[] = [];
  for (const camp of filteredCampaigns) {
    if (camp.tags.length === 0) {
      if (!normalizedFilterTag) {
        untaggedCamps.push(camp);
      }
      continue;
    }
    for (const tag of camp.tags) {
      if (normalizedFilterTag && tag !== normalizedFilterTag) continue;
      const list = campsByTag.get(tag) ?? [];
      list.push(camp);
      campsByTag.set(tag, list);
    }
  }

  const byTag: CubeGroupRow[] = Array.from(campsByTag.entries())
    .map(([tag, list]) =>
      buildGroupStats(
        `tag:${tag}`,
        `#${tag}`,
        list.map((c) => ({
          netPnl: c.netPnl,
          commission: c.commission,
          mae: c.maeMax,
          mfe: c.mfeMax,
        }))
      )
    )
    .sort((a, b) => b.netPnl - a.netPnl);

  if (untaggedCamps.length > 0) {
    byTag.push(
      buildGroupStats(
        '__untagged__',
        'Sin etiqueta',
        untaggedCamps.map((c) => ({
          netPnl: c.netPnl,
          commission: c.commission,
          mae: c.maeMax,
          mfe: c.mfeMax,
        })),
        'Campañas aún sin clasificar'
      )
    );
  }

  // Auditoría de estrategias activas faltantes por fecha (ej. falta cargar Excel o Día $0.00)
  const auditMap = new Map<string, AuditIncompleteDate>();
  if (!filters.strategyId && !filters.strategyVersionId && !hasTradeLevelFilter) {
    const activeStratRows = db
      .selectDistinct({ codeName: strategies.codeName })
      .from(strategies)
      .innerJoin(strategyVersions, eq(strategyVersions.strategyId, strategies.id))
      .where(
        and(
          eq(strategies.traderId, 'default'),
          eq(strategyVersions.isActive, true)
        )
      )
      .all()
      .map((r) => r.codeName);

    if (activeStratRows.length >= 2) {
      const presentByDate = new Map<string, Set<string>>();
      for (const row of byDate) {
        if (!row.label || !row.strategyCode) continue;
        const set = presentByDate.get(row.label) ?? new Set<string>();
        set.add(row.strategyCode);
        presentByDate.set(row.label, set);
      }

      for (const [date, presentSet] of presentByDate.entries()) {
        const missing = activeStratRows.filter((code) => !presentSet.has(code));
        if (missing.length > 0) {
          auditMap.set(date, {
            sessionDate: date,
            presentStrategies: Array.from(presentSet).sort(),
            missingStrategies: missing.sort(),
          });
        }
      }

      for (const row of byDate) {
        const audit = auditMap.get(row.label);
        if (audit) {
          row.missingStrategies = audit.missingStrategies;
        }
      }
    }
  }

  const auditIncompleteDates = Array.from(auditMap.values()).sort((a, b) =>
    b.sessionDate.localeCompare(a.sessionDate)
  );

  const timePeriods = {
    weekly: buildTimePeriodRows('weekly', filteredCampaigns, byDate),
    monthly: buildTimePeriodRows('monthly', filteredCampaigns, byDate),
    quarterly: buildTimePeriodRows('quarterly', filteredCampaigns, byDate),
    semiannual: buildTimePeriodRows('semiannual', filteredCampaigns, byDate),
    yearly: buildTimePeriodRows('yearly', filteredCampaigns, byDate),
  };

  return {
    kpis,
    charts: {
      equityCurve,
      comparativeEquity: {
        strategies: strategyCodesInOrder,
        points: comparativePoints,
      },
      dailyPnl,
      hourlyPnl,
      exitPnl,
    },
    campaigns: filteredCampaigns,
    cubes: {
      byDate,
      timePeriods,
      byStrategyVersion,
      byExitName,
      byHourBlock,
      byTag,
    },
    filterOptions: getAnalyticsFilterOptions(),
    auditIncompleteDates,
  };
}

/**
 * Reutilizable desde /importar para advertir qué fechas tienen sesiones de solo una
 * de las estrategias activas del catálogo.
 */
export function computeSessionCoverageAudit(): AuditIncompleteDate[] {
  return queryAnalyticsDashboard().auditIncompleteDates;
}
