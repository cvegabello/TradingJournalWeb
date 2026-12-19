import type {
  AnalyticsCampaignRow,
  AnalyticsLegRow,
  CubeGroupRow,
  DailyPnlPoint,
  TimeGranularity,
} from './analytics';

export type PivotDimensionKey =
  | 'time'
  | 'strategy_version'
  | 'account'
  | 'setup'
  | 'direction'
  | 'exit_name'
  | 'hour_block'
  | 'tag';

export interface PivotTreeNode {
  id: string;
  dimensionKey: PivotDimensionKey;
  levelBadge: string;
  label: string;
  subLabel?: string;
  sortKey?: string;
  count: number;
  isLegLevel: boolean;
  wins: number;
  winRate: number;
  profitFactorLabel: string;
  netPnl: number;
  commission: number;
  maeMax: number;
  mfeMax: number;
  activeDays: number;
  zeroTradeDays: number;
  isZeroTradeDay?: boolean;
  sessionId?: number;
  accountName?: string;
  environment?: string;
  strategyCode?: string;
  versionTag?: string;
  instrument?: string;
  attachmentsCount?: number;
  hasNotes?: boolean;
  missingStrategies?: string[];
  matchedCampaigns?: AnalyticsCampaignRow[];
  children: PivotTreeNode[];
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

const TIME_ORDER: TimeGranularity[] = [
  'yearly',
  'semiannual',
  'quarterly',
  'monthly',
  'weekly',
  'daily',
];

const TIME_BADGE: Record<TimeGranularity, string> = {
  yearly: 'Año',
  semiannual: 'Semestre',
  quarterly: 'Trimestre',
  monthly: 'Mes',
  weekly: 'Semana',
  daily: 'Sesión',
};

export const TIME_GRANULARITY_OPTIONS: Array<{
  id: TimeGranularity;
  label: string;
}> = [
  { id: 'daily', label: 'Diaria' },
  { id: 'weekly', label: 'Semanal' },
  { id: 'monthly', label: 'Mensual' },
  { id: 'quarterly', label: 'Trimestral (Q)' },
  { id: 'semiannual', label: 'Semestral' },
  { id: 'yearly', label: 'Anual' },
];

export const PIVOT_DIMENSION_LABELS: Record<PivotDimensionKey, string> = {
  time: 'Tiempo',
  strategy_version: 'Estrategia + Versión',
  account: 'Cuenta · Entorno',
  setup: 'Setup',
  direction: 'Dirección',
  exit_name: 'Motivo de Salida',
  hour_block: 'Hora del Día',
  tag: 'Etiqueta (Tag)',
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formatProfitFactorLabel(
  grossWins: number,
  grossLossesAbs: number
): string {
  if (grossWins === 0 && grossLossesAbs === 0) return 'N/A';
  if (grossLossesAbs === 0) return '∞';
  return round2(grossWins / grossLossesAbs).toFixed(2);
}

function formatShortUtcDate(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = MONTHS_ES_SHORT[d.getUTCMonth()] ?? '';
  return `${day} ${month}`;
}

function formatHourBlock(hour: number): string {
  const start = `${String(hour).padStart(2, '0')}:00`;
  const end = `${String((hour + 1) % 24).padStart(2, '0')}:00`;
  return `${start}–${end}`;
}

export function getTimeBucketInfo(
  dateStr: string,
  granularity: Exclude<TimeGranularity, 'daily'>,
  boundedDates?: string[]
): { key: string; label: string; sortKey: string } {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return { key: dateStr, label: dateStr, sortKey: dateStr };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (granularity === 'yearly') {
    return { key: String(year), label: String(year), sortKey: String(year) };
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
  const dayNum = utc.getUTCDay() || 7;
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
  let rangeText = `${formatShortUtcDate(monday)} – ${formatShortUtcDate(sunday)}`;
  if (boundedDates && boundedDates.length > 0) {
    const sorted = [...boundedDates].sort();
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (first !== last) {
      const fDate = new Date(`${first}T00:00:00Z`);
      const lDate = new Date(`${last}T00:00:00Z`);
      rangeText = `${formatShortUtcDate(fDate)} – ${formatShortUtcDate(lDate)}`;
    } else {
      const fDate = new Date(`${first}T00:00:00Z`);
      rangeText = formatShortUtcDate(fDate);
    }
  }

  return {
    key: `${isoYear}-W${wkStr}`,
    label: `Sem ${wkStr} · ${rangeText} ${year}`,
    sortKey: `${isoYear}-W${wkStr}`,
  };
}

interface LegWithContext extends AnalyticsLegRow {
  sessionId: number;
  sessionDate: string;
  instrument: string;
  environment: string;
  accountName: string;
  strategyCode: string;
  versionTag: string;
  setupName: string;
  direction: string;
  hourBucket: number;
  tags: string[];
}

function summarizeCampaignItems(
  items: AnalyticsCampaignRow[],
  zeroDaysCount = 0
) {
  const count = items.length;
  let netPnl = 0;
  let commission = 0;
  let wins = 0;
  let sumWins = 0;
  let sumLossesAbs = 0;
  let maeMax = 0;
  let mfeMax = 0;
  const activeDates = new Set<string>();

  for (const c of items) {
    netPnl += c.netPnl;
    commission += c.commission;
    activeDates.add(c.sessionDate);
    if (c.netPnl > 0) {
      wins += 1;
      sumWins += c.netPnl;
    } else if (c.netPnl < 0) {
      sumLossesAbs += Math.abs(c.netPnl);
    }
    if (c.maeMax > maeMax) maeMax = c.maeMax;
    if (c.mfeMax > mfeMax) mfeMax = c.mfeMax;
  }

  return {
    count,
    wins,
    winRate: count > 0 ? round2((wins / count) * 100) : 0,
    profitFactorLabel: formatProfitFactorLabel(sumWins, sumLossesAbs),
    netPnl: round2(netPnl),
    commission: round2(commission),
    maeMax: round2(maeMax),
    mfeMax: round2(mfeMax),
    activeDays: activeDates.size,
    zeroTradeDays: zeroDaysCount,
  };
}

function summarizeLegItems(items: LegWithContext[]) {
  const count = items.length;
  let netPnl = 0;
  let commission = 0;
  let wins = 0;
  let sumWins = 0;
  let sumLossesAbs = 0;
  let maeMax = 0;
  let mfeMax = 0;
  const activeDates = new Set<string>();

  for (const l of items) {
    netPnl += l.netPnl;
    commission += l.commission;
    activeDates.add(l.sessionDate);
    if (l.netPnl > 0) {
      wins += 1;
      sumWins += l.netPnl;
    } else if (l.netPnl < 0) {
      sumLossesAbs += Math.abs(l.netPnl);
    }
    if (l.mae > maeMax) maeMax = l.mae;
    if (l.mfe > mfeMax) mfeMax = l.mfe;
  }

  return {
    count,
    wins,
    winRate: count > 0 ? round2((wins / count) * 100) : 0,
    profitFactorLabel: formatProfitFactorLabel(sumWins, sumLossesAbs),
    netPnl: round2(netPnl),
    commission: round2(commission),
    maeMax: round2(maeMax),
    mfeMax: round2(mfeMax),
    activeDays: activeDates.size,
    zeroTradeDays: 0,
  };
}

function sortCampaignsChronological(
  items: AnalyticsCampaignRow[]
): AnalyticsCampaignRow[] {
  return [...items].sort(
    (a, b) =>
      a.entryTime.localeCompare(b.entryTime) ||
      a.exitTime.localeCompare(b.exitTime) ||
      a.id - b.id
  );
}

/**
 * Calcula el acumulado cronológico independiente por estrategia sobre el conjunto
 * de campañas filtrado. El valor queda fijo por campaign.id aunque se reordene la tabla.
 */
export function computeCumulativeByStrategy(
  campaigns: AnalyticsCampaignRow[]
): Map<number, number> {
  const ordered = sortCampaignsChronological(campaigns);
  const runningByStrategy = new Map<string, number>();
  const result = new Map<number, number>();

  for (const camp of ordered) {
    const next = round2((runningByStrategy.get(camp.strategyCode) ?? 0) + camp.netPnl);
    runningByStrategy.set(camp.strategyCode, next);
    result.set(camp.id, next);
  }

  return result;
}

export interface DailyChartPeriodPoint {
  key: string;
  label: string;
  sortKey: string;
  netPnl: number;
  cumulativePeriodPnl: number;
  campaigns: number;
  activeDays: number;
  zeroTradeDays: number;
  isZeroTradeOnly: boolean;
}

/**
 * Agrupa la serie de PnL por Día según la granularidad temporal elegida
 * (Diaria, Semanal, Mensual, Trimestral, Semestral o Anual).
 */
export function aggregateDailyPnlByGranularity(
  dailyPnl: DailyPnlPoint[],
  granularity: TimeGranularity
): DailyChartPeriodPoint[] {
  if (dailyPnl.length === 0) return [];

  if (granularity === 'daily') {
    const sorted = [...dailyPnl].sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    return sorted.map((pt) => {
      running = round2(running + pt.netPnl);
      return {
        key: pt.date,
        label: pt.date,
        sortKey: pt.date,
        netPnl: round2(pt.netPnl),
        cumulativePeriodPnl: running,
        campaigns: pt.campaigns,
        activeDays: pt.isZeroTradeOnly ? 0 : 1,
        zeroTradeDays: pt.isZeroTradeOnly ? 1 : 0,
        isZeroTradeOnly: pt.isZeroTradeOnly,
      };
    });
  }

  const buckets = new Map<
    string,
    {
      dates: string[];
      netPnl: number;
      campaigns: number;
      activeDays: number;
      zeroTradeDays: number;
    }
  >();

  for (const pt of dailyPnl) {
    const meta = getTimeBucketInfo(pt.date, granularity);
    const entry = buckets.get(meta.key) ?? {
      dates: [],
      netPnl: 0,
      campaigns: 0,
      activeDays: 0,
      zeroTradeDays: 0,
    };
    entry.dates.push(pt.date);
    entry.netPnl += pt.netPnl;
    entry.campaigns += pt.campaigns;
    if (pt.isZeroTradeOnly) {
      entry.zeroTradeDays += 1;
    } else {
      entry.activeDays += 1;
    }
    buckets.set(meta.key, entry);
  }

  const items = Array.from(buckets.entries())
    .map(([key, bucket]) => {
      const meta = getTimeBucketInfo(
        bucket.dates[0],
        granularity,
        granularity === 'weekly' ? bucket.dates : undefined
      );
      return {
        key,
        label: meta.label,
        sortKey: meta.sortKey,
        netPnl: round2(bucket.netPnl),
        campaigns: bucket.campaigns,
        activeDays: bucket.activeDays,
        zeroTradeDays: bucket.zeroTradeDays,
        isZeroTradeOnly: bucket.activeDays === 0 && bucket.zeroTradeDays > 0,
      };
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  let running = 0;
  return items.map((item) => {
    running = round2(running + item.netPnl);
    return {
      ...item,
      cumulativePeriodPnl: running,
    };
  });
}

function sessionRowToLeafNode(
  row: CubeGroupRow,
  parentId: string,
  sessionCampaigns: AnalyticsCampaignRow[]
): PivotTreeNode {
  return {
    id: `${parentId}|${row.key}`,
    dimensionKey: 'time',
    levelBadge: 'Sesión',
    label: row.label,
    subLabel: row.subLabel,
    count: row.count,
    isLegLevel: false,
    wins: row.wins,
    winRate: row.winRate,
    profitFactorLabel: row.profitFactorLabel,
    netPnl: row.netPnl,
    commission: row.commission,
    maeMax: row.maeMax,
    mfeMax: row.mfeMax,
    activeDays: row.isZeroTradeDay ? 0 : 1,
    zeroTradeDays: row.isZeroTradeDay ? 1 : 0,
    isZeroTradeDay: row.isZeroTradeDay,
    sessionId: row.sessionId,
    accountName: row.accountName,
    environment: row.environment,
    strategyCode: row.strategyCode,
    versionTag: row.versionTag,
    instrument: row.instrument,
    attachmentsCount: row.attachmentsCount,
    hasNotes: row.hasNotes,
    missingStrategies: row.missingStrategies,
    matchedCampaigns:
      sessionCampaigns.length > 0
        ? sortCampaignsChronological(sessionCampaigns)
        : undefined,
    children: [],
  };
}

/**
 * Construye jerarquía temporal estricta nivel por nivel:
 * Anual -> Semestral -> Trimestral -> Mensual -> Semanal -> Diaria (Sesiones).
 */
export function buildStrictTimeTree(
  granularity: TimeGranularity,
  campaigns: AnalyticsCampaignRow[],
  dailyRows: CubeGroupRow[],
  parentId = 'time'
): PivotTreeNode[] {
  if (granularity === 'daily') {
    const campsBySession = new Map<number, AnalyticsCampaignRow[]>();
    for (const camp of campaigns) {
      const list = campsBySession.get(camp.sessionId) ?? [];
      list.push(camp);
      campsBySession.set(camp.sessionId, list);
    }
    return dailyRows.map((row) =>
      sessionRowToLeafNode(
        row,
        parentId,
        row.sessionId ? campsBySession.get(row.sessionId) ?? [] : []
      )
    );
  }

  const currentIdx = TIME_ORDER.indexOf(granularity);
  const nextGranularity = TIME_ORDER[currentIdx + 1] ?? 'daily';

  const campsByKey = new Map<string, AnalyticsCampaignRow[]>();
  const daysByKey = new Map<string, CubeGroupRow[]>();
  const datesByKey = new Map<string, string[]>();

  for (const camp of campaigns) {
    const meta = getTimeBucketInfo(camp.sessionDate, granularity);
    const list = campsByKey.get(meta.key) ?? [];
    list.push(camp);
    campsByKey.set(meta.key, list);

    const dList = datesByKey.get(meta.key) ?? [];
    dList.push(camp.sessionDate);
    datesByKey.set(meta.key, dList);
  }

  for (const day of dailyRows) {
    const meta = getTimeBucketInfo(day.label, granularity);
    const list = daysByKey.get(meta.key) ?? [];
    list.push(day);
    daysByKey.set(meta.key, list);

    const dList = datesByKey.get(meta.key) ?? [];
    dList.push(day.label);
    datesByKey.set(meta.key, dList);
  }

  const sortedKeys = Array.from(datesByKey.keys()).sort((a, b) =>
    b.localeCompare(a)
  );

  return sortedKeys.map((key) => {
    const bucketCamps = campsByKey.get(key) ?? [];
    const bucketDays = daysByKey.get(key) ?? [];
    const bucketDates = datesByKey.get(key) ?? [];
    const meta = getTimeBucketInfo(
      bucketDates[0],
      granularity,
      granularity === 'weekly' ? bucketDates : undefined
    );

    const nodeId = `${parentId}|${key}`;
    const zeroDaysCount = bucketDays.filter((d) => d.isZeroTradeDay).length;
    const stats = summarizeCampaignItems(bucketCamps, zeroDaysCount);
    const children = buildStrictTimeTree(
      nextGranularity,
      bucketCamps,
      bucketDays,
      nodeId
    );

    return {
      id: nodeId,
      dimensionKey: 'time',
      levelBadge: TIME_BADGE[granularity],
      label: meta.label,
      subLabel:
        bucketCamps.length === 0
          ? `${zeroDaysCount} día(s) $0.00`
          : undefined,
      count: stats.count,
      isLegLevel: false,
      wins: stats.wins,
      winRate: stats.winRate,
      profitFactorLabel: stats.profitFactorLabel,
      netPnl: stats.netPnl,
      commission: stats.commission,
      maeMax: stats.maeMax,
      mfeMax: stats.mfeMax,
      activeDays: stats.activeDays,
      zeroTradeDays: stats.zeroTradeDays,
      isZeroTradeDay: bucketCamps.length === 0,
      children,
    };
  });
}

function normalizeTagFilter(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/^#+/, '').toLowerCase();
  return clean || undefined;
}

function getKeysForCampaign(
  camp: AnalyticsCampaignRow,
  dim: PivotDimensionKey,
  timeGranularity: TimeGranularity,
  activeFilterTag?: string
): Array<{ key: string; label: string; subLabel?: string; sortKey: string }> {
  switch (dim) {
    case 'time': {
      if (timeGranularity === 'daily') {
        return [
          {
            key: camp.sessionDate,
            label: camp.sessionDate,
            sortKey: camp.sessionDate,
          },
        ];
      }
      const meta = getTimeBucketInfo(camp.sessionDate, timeGranularity);
      return [{ key: meta.key, label: meta.label, sortKey: meta.sortKey }];
    }
    case 'strategy_version':
      return [
        {
          key: `${camp.strategyCode}|${camp.versionTag}`,
          label: `${camp.strategyCode} (${camp.versionTag})`,
          subLabel: camp.strategyDisplayName,
          sortKey: `${camp.strategyCode}|${camp.versionTag}`,
        },
      ];
    case 'account':
      return [
        {
          key: `${camp.accountName}|${camp.environment}`,
          label: `${camp.accountName} · ${camp.environment}`,
          sortKey: `${camp.accountName}|${camp.environment}`,
        },
      ];
    case 'setup':
      return [
        {
          key: camp.setupName,
          label: camp.setupName,
          sortKey: camp.setupName,
        },
      ];
    case 'direction':
      return [
        {
          key: camp.direction,
          label: camp.direction,
          sortKey: camp.direction,
        },
      ];
    case 'hour_block':
      return [
        {
          key: String(camp.hourBucket).padStart(2, '0'),
          label: formatHourBlock(camp.hourBucket),
          sortKey: String(camp.hourBucket).padStart(2, '0'),
        },
      ];
    case 'tag': {
      // Si el usuario filtró explícitamente por una etiqueta, solo agrupar bajo esa etiqueta (sin explotar co-etiquetas del mismo trade)
      if (activeFilterTag) {
        const matched = camp.tags.find(
          (t) => normalizeTagFilter(t) === activeFilterTag
        );
        if (!matched) return [];
        return [
          {
            key: `tag:${matched}`,
            label: `#${matched}`,
            sortKey: matched,
          },
        ];
      }
      if (camp.tags.length === 0) {
        return [
          {
            key: '__untagged__',
            label: 'Sin etiqueta',
            subLabel: 'Campañas sin clasificar',
            sortKey: 'zzz_untagged',
          },
        ];
      }
      return camp.tags.map((t) => ({
        key: `tag:${t}`,
        label: `#${t}`,
        sortKey: t,
      }));
    }
    default:
      return [];
  }
}

function getKeysForLeg(
  leg: LegWithContext,
  dim: PivotDimensionKey,
  timeGranularity: TimeGranularity,
  activeFilterTag?: string,
  activeFilterExitName?: string
): Array<{ key: string; label: string; subLabel?: string; sortKey: string }> {
  if (dim === 'exit_name') {
    if (activeFilterExitName && leg.exitName !== activeFilterExitName) {
      return [];
    }
    return [
      {
        key: leg.exitName,
        label: leg.exitName,
        sortKey: leg.exitName,
      },
    ];
  }
  // Reutilizar misma lógica contextual de campaña
  return getKeysForCampaign(
    {
      id: leg.campaignId,
      sessionId: leg.sessionId,
      externalUid: '',
      sessionDate: leg.sessionDate,
      instrument: leg.instrument,
      environment: leg.environment as AnalyticsCampaignRow['environment'],
      accountId: 0,
      accountName: leg.accountName,
      strategyId: 0,
      strategyCode: leg.strategyCode,
      strategyDisplayName: '',
      strategyVersionId: 0,
      versionTag: leg.versionTag,
      setupName: leg.setupName,
      direction: leg.direction as AnalyticsCampaignRow['direction'],
      entryTime: leg.entryTime,
      exitTime: leg.exitTime,
      hourBucket: leg.hourBucket,
      totalQty: leg.qty,
      grossPnl: leg.netPnl + leg.commission,
      commission: leg.commission,
      netPnl: leg.netPnl,
      maeMax: leg.mae,
      mfeMax: leg.mfe,
      hasRawLog: false,
      hasNotes: false,
      tagsCount: leg.tags.length,
      tags: leg.tags,
      attachmentsCount: 0,
      legs: [],
    },
    dim,
    timeGranularity,
    activeFilterTag
  );
}

function getKeysForZeroSession(
  row: CubeGroupRow,
  dim: PivotDimensionKey,
  timeGranularity: TimeGranularity
): Array<{ key: string; label: string; subLabel?: string; sortKey: string }> {
  if (dim === 'time') {
    if (timeGranularity === 'daily') {
      return [{ key: row.label, label: row.label, sortKey: row.label }];
    }
    const meta = getTimeBucketInfo(row.label, timeGranularity);
    return [{ key: meta.key, label: meta.label, sortKey: meta.sortKey }];
  }
  if (dim === 'strategy_version' && row.strategyCode) {
    const ver = row.versionTag ?? '';
    return [
      {
        key: `${row.strategyCode}|${ver}`,
        label: `${row.strategyCode} (${ver})`,
        sortKey: `${row.strategyCode}|${ver}`,
      },
    ];
  }
  if (dim === 'account' && row.accountName) {
    const env = row.environment ?? 'SIM';
    return [
      {
        key: `${row.accountName}|${env}`,
        label: `${row.accountName} · ${env}`,
        sortKey: `${row.accountName}|${env}`,
      },
    ];
  }
  return [];
}

function flattenLegs(campaigns: AnalyticsCampaignRow[]): LegWithContext[] {
  const legs: LegWithContext[] = [];
  for (const camp of campaigns) {
    for (const leg of camp.legs) {
      legs.push({
        ...leg,
        sessionId: camp.sessionId,
        sessionDate: camp.sessionDate,
        instrument: camp.instrument,
        environment: camp.environment,
        accountName: camp.accountName,
        strategyCode: camp.strategyCode,
        versionTag: camp.versionTag,
        setupName: camp.setupName,
        direction: camp.direction,
        hourBucket: camp.hourBucket,
        tags: camp.tags,
      });
    }
  }
  return legs;
}

const SESSION_COMPATIBLE_DIMS = new Set<PivotDimensionKey>([
  'time',
  'strategy_version',
  'account',
]);

function buildPivotLevelNodes(
  levels: PivotDimensionKey[],
  depth: number,
  timeGranularity: TimeGranularity,
  campaigns: AnalyticsCampaignRow[],
  zeroSessions: CubeGroupRow[],
  legs: LegWithContext[] | null,
  parentId: string,
  campaignById: Map<number, AnalyticsCampaignRow>,
  activeFilterTag?: string,
  activeFilterExitName?: string
): PivotTreeNode[] {
  const dim = levels[depth];
  if (!dim) return [];

  const isLeafLevel = depth === levels.length - 1;
  const usingLegs = legs !== null || dim === 'exit_name';
  const activeLegs =
    usingLegs ? legs ?? flattenLegs(campaigns) : null;

  // Caso especial: último nivel es Tiempo Diario con sesión única (enlazable a Expediente del Día)
  const canIncludeZero =
    !usingLegs && levels.every((l) => SESSION_COMPATIBLE_DIMS.has(l));

  if (usingLegs && activeLegs) {
    const grouped = new Map<
      string,
      {
        meta: { key: string; label: string; subLabel?: string; sortKey: string };
        items: LegWithContext[];
      }
    >();

    for (const leg of activeLegs) {
      for (const m of getKeysForLeg(
        leg,
        dim,
        timeGranularity,
        activeFilterTag,
        activeFilterExitName
      )) {
        const entry = grouped.get(m.key) ?? { meta: m, items: [] };
        entry.items.push(leg);
        grouped.set(m.key, entry);
      }
    }

    const nodes: PivotTreeNode[] = Array.from(grouped.values()).map(
      ({ meta, items }) => {
        const nodeId = `${parentId}|${meta.key}`;
        const stats = summarizeLegItems(items);
        const children = isLeafLevel
          ? []
          : buildPivotLevelNodes(
              levels,
              depth + 1,
              timeGranularity,
              campaigns,
              [],
              items,
              nodeId,
              campaignById,
              activeFilterTag,
              activeFilterExitName
            );

        let matchedCampaigns: AnalyticsCampaignRow[] | undefined;
        if (isLeafLevel) {
          const uniq = new Map<number, AnalyticsCampaignRow>();
          for (const leg of items) {
            const c = campaignById.get(leg.campaignId);
            if (c) uniq.set(c.id, c);
          }
          if (uniq.size > 0) {
            matchedCampaigns = sortCampaignsChronological(Array.from(uniq.values()));
          }
        }

        return {
          id: nodeId,
          dimensionKey: dim,
          levelBadge:
            dim === 'time'
              ? TIME_BADGE[timeGranularity]
              : PIVOT_DIMENSION_LABELS[dim],
          label: meta.label,
          subLabel: meta.subLabel,
          sortKey: meta.sortKey,
          count: stats.count,
          isLegLevel: true,
          wins: stats.wins,
          winRate: stats.winRate,
          profitFactorLabel: stats.profitFactorLabel,
          netPnl: stats.netPnl,
          commission: stats.commission,
          maeMax: stats.maeMax,
          mfeMax: stats.mfeMax,
          activeDays: stats.activeDays,
          zeroTradeDays: 0,
          matchedCampaigns,
          children,
        };
      }
    );

    if (dim === 'time') {
      return nodes.sort((a, b) =>
        (b.sortKey ?? b.label).localeCompare(a.sortKey ?? a.label)
      );
    }
    if (dim === 'hour_block') {
      return nodes.sort((a, b) => a.label.localeCompare(b.label));
    }
    return nodes.sort((a, b) => b.netPnl - a.netPnl);
  }

  // Nivel de Campañas (+ Sesiones $0.00 si aplica)
  const grouped = new Map<
    string,
    {
      meta: { key: string; label: string; subLabel?: string; sortKey: string };
      camps: AnalyticsCampaignRow[];
      zeros: CubeGroupRow[];
    }
  >();

  for (const camp of campaigns) {
    for (const m of getKeysForCampaign(
      camp,
      dim,
      timeGranularity,
      activeFilterTag
    )) {
      const entry = grouped.get(m.key) ?? { meta: m, camps: [], zeros: [] };
      entry.camps.push(camp);
      grouped.set(m.key, entry);
    }
  }

  if (canIncludeZero) {
    for (const zs of zeroSessions) {
      for (const m of getKeysForZeroSession(zs, dim, timeGranularity)) {
        const entry = grouped.get(m.key) ?? { meta: m, camps: [], zeros: [] };
        entry.zeros.push(zs);
        grouped.set(m.key, entry);
      }
    }
  }

  const nodes: PivotTreeNode[] = Array.from(grouped.entries()).map(
    ([, { meta, camps, zeros }]) => {
      const nodeId = `${parentId}|${meta.key}`;
      const stats = summarizeCampaignItems(camps, zeros.length);

      // Detectar si este nodo representa una única sesión diaria para abrir Expediente del Día con doble clic
      const uniqueSessionIds = new Set<number>([
        ...camps.map((c) => c.sessionId),
        ...zeros
          .map((z) => z.sessionId)
          .filter((id): id is number => Boolean(id)),
      ]);
      const singleSessionId =
        dim === 'time' &&
        timeGranularity === 'daily' &&
        uniqueSessionIds.size === 1
          ? Array.from(uniqueSessionIds)[0]
          : undefined;

      const children = isLeafLevel
        ? []
        : buildPivotLevelNodes(
            levels,
            depth + 1,
            timeGranularity,
            camps,
            zeros,
            null,
            nodeId,
            campaignById,
            activeFilterTag,
            activeFilterExitName
          );

      let matchedCampaigns: AnalyticsCampaignRow[] | undefined;
      if (isLeafLevel && camps.length > 0) {
        const uniq = new Map<number, AnalyticsCampaignRow>();
        for (const c of camps) uniq.set(c.id, c);
        matchedCampaigns = sortCampaignsChronological(Array.from(uniq.values()));
      }

      const firstCamp = camps[0];
      const firstZero = zeros[0];

      return {
        id: nodeId,
        dimensionKey: dim,
        levelBadge:
          dim === 'time'
            ? TIME_BADGE[timeGranularity]
            : PIVOT_DIMENSION_LABELS[dim],
        label: meta.label,
        subLabel:
          camps.length === 0
            ? `${zeros.length} día(s) $0.00`
            : meta.subLabel,
        sortKey: meta.sortKey,
        count: stats.count,
        isLegLevel: false,
        wins: stats.wins,
        winRate: stats.winRate,
        profitFactorLabel: stats.profitFactorLabel,
        netPnl: stats.netPnl,
        commission: stats.commission,
        maeMax: stats.maeMax,
        mfeMax: stats.mfeMax,
        activeDays: stats.activeDays,
        zeroTradeDays: stats.zeroTradeDays,
        isZeroTradeDay: camps.length === 0,
        sessionId: singleSessionId,
        accountName: singleSessionId
          ? (firstCamp?.accountName ?? firstZero?.accountName)
          : undefined,
        environment: singleSessionId
          ? (firstCamp?.environment ?? firstZero?.environment)
          : undefined,
        strategyCode: singleSessionId
          ? (firstCamp?.strategyCode ?? firstZero?.strategyCode)
          : undefined,
        versionTag: singleSessionId
          ? (firstCamp?.versionTag ?? firstZero?.versionTag)
          : undefined,
        instrument: singleSessionId
          ? (firstCamp?.instrument ?? firstZero?.instrument)
          : undefined,
        attachmentsCount: singleSessionId ? firstZero?.attachmentsCount : undefined,
        hasNotes: singleSessionId ? firstZero?.hasNotes : undefined,
        missingStrategies: singleSessionId ? firstZero?.missingStrategies : undefined,
        matchedCampaigns,
        children,
      };
    }
  );

  if (dim === 'time') {
    return nodes.sort((a, b) =>
      (b.sortKey ?? b.label).localeCompare(a.sortKey ?? a.label)
    );
  }
  if (dim === 'hour_block') {
    return nodes.sort((a, b) => a.label.localeCompare(b.label));
  }
  return nodes.sort((a, b) => b.netPnl - a.netPnl);
}

/**
 * Punto de entrada principal para el Cubo Dinámico:
 * - Si solo está seleccionada la dimensión 'time' (sin sub-niveles), aplica jerarquía
 *   estricta nivel por nivel (Anual -> Semestral -> Trimestral -> Mensual -> Semanal -> Diaria).
 * - Si hay 2 o 3 dimensiones combinadas, arma el árbol dinámico multi-nivel.
 */
export function buildDynamicPivotTree(params: {
  levels: PivotDimensionKey[];
  timeGranularity: TimeGranularity;
  campaigns: AnalyticsCampaignRow[];
  dailyRows: CubeGroupRow[];
  activeFilterTag?: string;
  activeFilterExitName?: string;
}): PivotTreeNode[] {
  const cleanLevels = params.levels.filter((l, idx, arr) => arr.indexOf(l) === idx);
  if (cleanLevels.length === 0) return [];

  if (cleanLevels.length === 1 && cleanLevels[0] === 'time') {
    return buildStrictTimeTree(
      params.timeGranularity,
      params.campaigns,
      params.dailyRows
    );
  }

  const zeroSessions = params.dailyRows.filter((d) => d.isZeroTradeDay);
  const campaignById = new Map<number, AnalyticsCampaignRow>(
    params.campaigns.map((c) => [c.id, c])
  );
  return buildPivotLevelNodes(
    cleanLevels,
    0,
    params.timeGranularity,
    params.campaigns,
    zeroSessions,
    null,
    'pivot',
    campaignById,
    normalizeTagFilter(params.activeFilterTag),
    params.activeFilterExitName?.trim() || undefined
  );
}
