import crypto from 'node:crypto';
import * as XLSX from 'xlsx';

import type { TradeDirection, TradingEnvironment } from '@/db/schema';

export interface ParsedNt8Leg {
  tradeNumber: string;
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
  externalUid: string;
}

export interface ParsedNt8Campaign {
  externalUid: string;
  accountName: string;
  strategyCode: string;
  instrument: string;
  setupName: string;
  direction: TradeDirection;
  entryTime: string;
  exitTime: string;
  sessionDate: string;
  totalQty: number;
  grossPnl: number;
  commission: number;
  netPnl: number;
  maeMax: number;
  mfeMax: number;
  legs: ParsedNt8Leg[];
}

export interface ParsedSessionGroup {
  groupKey: string;
  accountName: string;
  strategyCode: string;
  instrument: string;
  sessionDate: string;
  inferredEnvironment: TradingEnvironment;
  campaigns: ParsedNt8Campaign[];
  totalNetPnl: number;
}

export interface ParseNt8Result {
  fileName: string;
  totalRowsRead: number;
  sessions: ParsedSessionGroup[];
  warnings: string[];
}

interface RawNormalizedRow {
  tradeNumber: string;
  instrument: string;
  accountName: string;
  strategyCode: string;
  direction: TradeDirection;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  entryTime: string;
  entryTimeMs: number;
  exitTime: string;
  exitTimeMs: number;
  entryName: string;
  exitName: string;
  profit: number;
  commissionTotal: number;
  mae: number;
  mfe: number;
  bars: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Convierte montos de NT8 como "$56.20", "($18.80)", "-$78.90" o números a float.
 */
export function parseNt8Money(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (value === null || value === undefined) {
    return 0;
  }

  let str = String(value).trim();
  if (!str) return 0;

  let negative = false;
  if (str.startsWith('(') && str.endsWith(')')) {
    negative = true;
    str = str.slice(1, -1);
  }
  if (str.includes('-')) {
    negative = true;
  }

  const cleaned = str.replace(/[$,\s+-]/g, '');
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return negative ? -Math.abs(parsed) : parsed;
}

/**
 * Convierte fechas seriales Excel (OADate) o strings de NinjaTrader 8
 * a formato ISO local estable "YYYY-MM-DDTHH:mm:ss" sin desfase por zona horaria.
 */
export function parseNt8DateTime(value: unknown): { iso: string; ms: number } {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const iso = `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(
        2,
        '0'
      )}-${String(parsed.d).padStart(2, '0')}T${String(parsed.H).padStart(
        2,
        '0'
      )}:${String(parsed.M).padStart(2, '0')}:${String(Math.round(parsed.S)).padStart(
        2,
        '0'
      )}`;
      const ms = Date.UTC(
        parsed.y,
        parsed.m - 1,
        parsed.d,
        parsed.H,
        parsed.M,
        Math.round(parsed.S)
      );
      return { iso, ms };
    }
  }

  const raw = String(value ?? '').trim();
  if (!raw) {
    throw new Error('Fecha/hora vacía en fila de NinjaTrader 8.');
  }

  // Formato ISO o "YYYY-MM-DD HH:mm:ss" (con opcional offset/ms)
  const isoLike = raw.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?/
  );
  if (isoLike) {
    const [, y, m, d, h, min, s = '0'] = isoLike;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    const hour = Number(h);
    const minute = Number(min);
    const second = Number(s);
    const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(
      2,
      '0'
    )}-${String(day).padStart(2, '0')}T${String(hour).padStart(
      2,
      '0'
    )}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
    const ms = Date.UTC(year, month - 1, day, hour, minute, second);
    return { iso, ms };
  }

  // Formato US NT8: "11/17/2026 11:18:04 AM" o "11/17/2026 23:18:04"
  const usLike = raw.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i
  );
  if (usLike) {
    const [, m, d, y, hRaw, min, s = '0', ampm] = usLike;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    let hour = Number(hRaw);
    const minute = Number(min);
    const second = Number(s);

    if (ampm) {
      const upper = ampm.toUpperCase();
      if (upper === 'PM' && hour < 12) hour += 12;
      if (upper === 'AM' && hour === 12) hour = 0;
    }

    const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(
      2,
      '0'
    )}-${String(day).padStart(2, '0')}T${String(hour).padStart(
      2,
      '0'
    )}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
    const ms = Date.UTC(year, month - 1, day, hour, minute, second);
    return { iso, ms };
  }

  const fallback = new Date(raw);
  if (!Number.isNaN(fallback.getTime())) {
    const iso = fallback.toISOString().slice(0, 19);
    return { iso, ms: fallback.getTime() };
  }

  throw new Error(`No se pudo interpretar la fecha/hora: "${raw}"`);
}

/**
 * Deriva un nombre de setup limpio quitando sufijos de pata (_C1, _T1...) y dirección (_Long, _Short).
 * Ej.: "Ratchet_Long_C1" -> "Ratchet", "Dumbo_Short_T1" -> "Dumbo".
 */
export function deriveSetupName(entryName: string): string {
  const cleaned = entryName
    .trim()
    .replace(/_(?:C|T)\d+$/i, '')
    .replace(/_(?:Long|Short)$/i, '')
    .trim();

  return cleaned || entryName.trim() || 'Sin setup';
}

export function inferEnvironmentFromAccount(accountName: string): TradingEnvironment {
  const upper = accountName.toUpperCase();
  if (upper.includes('PLAYBACK') || upper.includes('REPLAY')) return 'PLAYBACK';
  if (upper.includes('LIVE') || upper.includes('REAL')) return 'LIVE';
  if (upper.includes('BACKTEST')) return 'BACKTEST';
  return 'SIM';
}

function normalizeHeaderKey(key: string): string {
  return key.trim().toLowerCase().replace(/\s+/g, ' ');
}

function getColumnValue(
  normalizedRow: Record<string, unknown>,
  candidates: string[]
): unknown {
  for (const candidate of candidates) {
    if (candidate in normalizedRow) {
      return normalizedRow[candidate];
    }
  }
  return undefined;
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

/**
 * NinjaTrader 8 exporta archivos .xlsx con <dimension ref="A1:J..."/> truncada
 * en la columna J aunque las celdas K..W (Entry name, Profit, MAE, MFE, etc.) sí
 * existen en el XML. Recalcular '!ref' asegura leer todas las 23 columnas.
 */
export function recomputeSheetRange(sheet: XLSX.WorkSheet): void {
  let minR = Number.POSITIVE_INFINITY;
  let minC = Number.POSITIVE_INFINITY;
  let maxR = -1;
  let maxC = -1;

  for (const key of Object.keys(sheet)) {
    if (key.startsWith('!')) continue;
    if (!/^[A-Z]+\d+$/i.test(key)) continue;
    const cell = XLSX.utils.decode_cell(key);
    if (cell.r < minR) minR = cell.r;
    if (cell.c < minC) minC = cell.c;
    if (cell.r > maxR) maxR = cell.r;
    if (cell.c > maxC) maxC = cell.c;
  }

  if (maxR >= 0 && maxC >= 0) {
    sheet['!ref'] = XLSX.utils.encode_range({
      s: { r: minR, c: minC },
      e: { r: maxR, c: maxC },
    });
  }
}

/**
 * Parsea un buffer .xlsx o .csv exportado desde Strategy Performance (NinjaTrader 8),
 * agrupa patas en Campañas y agrupa campañas en Sesiones.
 */
export function parseNt8WorkbookBuffer(
  buffer: Buffer,
  fileName: string
): ParseNt8Result {
  const workbook = XLSX.read(buffer, {
    type: 'buffer',
    cellDates: false,
    raw: true,
  });

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error(`El archivo "${fileName}" no contiene hojas legibles.`);
  }

  const sheet = workbook.Sheets[firstSheetName];
  recomputeSheetRange(sheet);
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: true,
  });

  if (rawObjects.length === 0) {
    return {
      fileName,
      totalRowsRead: 0,
      sessions: [],
      warnings: ['El archivo no contiene filas de operaciones.'],
    };
  }

  const warnings: string[] = [];
  const normalizedRows: RawNormalizedRow[] = [];

  for (let idx = 0; idx < rawObjects.length; idx += 1) {
    const raw = rawObjects[idx];
    const rowMap: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      rowMap[normalizeHeaderKey(k)] = v;
    }

    const accountName = String(
      getColumnValue(rowMap, ['account']) ?? ''
    ).trim();
    const strategyCode = String(
      getColumnValue(rowMap, ['strategy']) ?? ''
    ).trim();
    const instrument = String(
      getColumnValue(rowMap, ['instrument']) ?? ''
    ).trim();
    const marketPosRaw = String(
      getColumnValue(rowMap, ['market pos.', 'market pos', 'market position']) ?? ''
    )
      .trim()
      .toUpperCase();

    // Ignorar posibles filas totales o vacías al final del reporte
    if (!instrument && !accountName && !strategyCode) {
      continue;
    }
    if (!accountName || !strategyCode || !instrument) {
      warnings.push(
        `Fila ${idx + 2}: falta Account, Strategy o Instrument; fila omitida.`
      );
      continue;
    }

    const direction: TradeDirection =
      marketPosRaw === 'SHORT' ? 'SHORT' : 'LONG';

    const entryRaw = getColumnValue(rowMap, ['entry time']);
    const exitRaw = getColumnValue(rowMap, ['exit time']);
    const entryParsed = parseNt8DateTime(entryRaw);
    const exitParsed = exitRaw ? parseNt8DateTime(exitRaw) : entryParsed;

    const tradeNumber = String(
      getColumnValue(rowMap, ['trade number', 'trade #']) ?? idx + 1
    ).trim();
    const qty = Math.max(
      1,
      Math.round(parseNt8Money(getColumnValue(rowMap, ['qty']) ?? 1) || 1)
    );
    const entryPrice = parseNt8Money(
      getColumnValue(rowMap, ['entry price']) ?? 0
    );
    const exitPrice = parseNt8Money(
      getColumnValue(rowMap, ['exit price']) ?? 0
    );
    const entryName = String(
      getColumnValue(rowMap, ['entry name']) ?? 'Entry'
    ).trim();
    const exitName = String(
      getColumnValue(rowMap, ['exit name']) ?? 'Exit'
    ).trim();

    const profit = parseNt8Money(getColumnValue(rowMap, ['profit']));
    const commission = parseNt8Money(getColumnValue(rowMap, ['commission']));
    const clearingFee = parseNt8Money(getColumnValue(rowMap, ['clearing fee']));
    const exchangeFee = parseNt8Money(getColumnValue(rowMap, ['exchange fee']));
    const ipFee = parseNt8Money(getColumnValue(rowMap, ['ip fee']));
    const nfaFee = parseNt8Money(getColumnValue(rowMap, ['nfa fee']));
    const commissionTotal = round2(
      commission + clearingFee + exchangeFee + ipFee + nfaFee
    );

    const mae = parseNt8Money(getColumnValue(rowMap, ['mae']));
    const mfe = parseNt8Money(getColumnValue(rowMap, ['mfe']));
    const bars = Math.max(
      0,
      Math.round(Number(getColumnValue(rowMap, ['bars']) ?? 0) || 0)
    );

    normalizedRows.push({
      tradeNumber,
      instrument,
      accountName,
      strategyCode,
      direction,
      qty,
      entryPrice,
      exitPrice,
      entryTime: entryParsed.iso,
      entryTimeMs: entryParsed.ms,
      exitTime: exitParsed.iso,
      exitTimeMs: exitParsed.ms,
      entryName,
      exitName,
      profit: round2(profit),
      commissionTotal,
      mae: round2(mae),
      mfe: round2(mfe),
      bars,
    });
  }

  // Ordenar para agrupar patas en campañas (tolerancia 0–2s en entryTime)
  normalizedRows.sort((a, b) => {
    if (a.accountName !== b.accountName)
      return a.accountName.localeCompare(b.accountName);
    if (a.strategyCode !== b.strategyCode)
      return a.strategyCode.localeCompare(b.strategyCode);
    if (a.instrument !== b.instrument)
      return a.instrument.localeCompare(b.instrument);
    if (a.direction !== b.direction) return a.direction.localeCompare(b.direction);
    if (a.entryTimeMs !== b.entryTimeMs) return a.entryTimeMs - b.entryTimeMs;
    return Number(a.tradeNumber) - Number(b.tradeNumber);
  });

  const clusters: RawNormalizedRow[][] = [];
  for (const row of normalizedRows) {
    const prevCluster = clusters[clusters.length - 1];
    if (prevCluster) {
      const anchor = prevCluster[0];
      const sameContext =
        anchor.accountName === row.accountName &&
        anchor.strategyCode === row.strategyCode &&
        anchor.instrument === row.instrument &&
        anchor.direction === row.direction;
      const withinTolerance = Math.abs(row.entryTimeMs - anchor.entryTimeMs) <= 2000;

      if (sameContext && withinTolerance) {
        prevCluster.push(row);
        continue;
      }
    }
    clusters.push([row]);
  }

  // Convertir cada clúster en Campaña
  const campaigns: ParsedNt8Campaign[] = clusters.map((cluster) => {
    const first = cluster[0];
    let minEntry = cluster[0];
    let maxExit = cluster[0];
    let totalQty = 0;
    let netPnl = 0;
    let commission = 0;
    let maeMax = 0;
    let mfeMax = 0;

    const legs: ParsedNt8Leg[] = cluster.map((r) => {
      if (r.entryTimeMs < minEntry.entryTimeMs) minEntry = r;
      if (r.exitTimeMs > maxExit.exitTimeMs) maxExit = r;
      totalQty += r.qty;
      netPnl += r.profit;
      commission += r.commissionTotal;
      if (r.mae > maeMax) maeMax = r.mae;
      if (r.mfe > mfeMax) mfeMax = r.mfe;

      const legUid = sha256Hex(
        [
          r.accountName,
          r.strategyCode,
          r.tradeNumber,
          r.entryTime,
          r.exitTime,
          r.entryName,
          r.exitName,
          r.qty,
          r.profit.toFixed(2),
        ].join('|')
      );

      return {
        tradeNumber: r.tradeNumber,
        entryName: r.entryName,
        exitName: r.exitName,
        qty: r.qty,
        entryPrice: r.entryPrice,
        exitPrice: r.exitPrice,
        entryTime: r.entryTime,
        exitTime: r.exitTime,
        netPnl: r.profit,
        commission: r.commissionTotal,
        bars: r.bars,
        mae: r.mae,
        mfe: r.mfe,
        externalUid: legUid,
      };
    });

    const roundedNet = round2(netPnl);
    const roundedComm = round2(commission);
    const roundedGross = round2(roundedNet + roundedComm);
    const sessionDate = minEntry.entryTime.slice(0, 10);

    const campaignUid = sha256Hex(
      [
        first.accountName,
        first.strategyCode,
        first.instrument,
        first.direction,
        minEntry.entryTime,
        minEntry.entryPrice.toFixed(4),
        totalQty,
      ].join('|')
    );

    return {
      externalUid: campaignUid,
      accountName: first.accountName,
      strategyCode: first.strategyCode,
      instrument: first.instrument,
      setupName: deriveSetupName(minEntry.entryName),
      direction: first.direction,
      entryTime: minEntry.entryTime,
      exitTime: maxExit.exitTime,
      sessionDate,
      totalQty,
      grossPnl: roundedGross,
      commission: roundedComm,
      netPnl: roundedNet,
      maeMax: round2(maeMax),
      mfeMax: round2(mfeMax),
      legs,
    };
  });

  // Ordenar campañas cronológicamente dentro del archivo
  campaigns.sort((a, b) => a.entryTime.localeCompare(b.entryTime));

  // Agrupar campañas en sesiones (account + strategy + instrument + sessionDate)
  const sessionMap = new Map<string, ParsedSessionGroup>();
  for (const camp of campaigns) {
    const groupKey = `${camp.accountName}|${camp.strategyCode}|${camp.instrument}|${camp.sessionDate}`;
    let group = sessionMap.get(groupKey);
    if (!group) {
      group = {
        groupKey,
        accountName: camp.accountName,
        strategyCode: camp.strategyCode,
        instrument: camp.instrument,
        sessionDate: camp.sessionDate,
        inferredEnvironment: inferEnvironmentFromAccount(camp.accountName),
        campaigns: [],
        totalNetPnl: 0,
      };
      sessionMap.set(groupKey, group);
    }
    group.campaigns.push(camp);
    group.totalNetPnl = round2(group.totalNetPnl + camp.netPnl);
  }

  return {
    fileName,
    totalRowsRead: normalizedRows.length,
    sessions: Array.from(sessionMap.values()),
    warnings,
  };
}
