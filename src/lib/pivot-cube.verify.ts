import assert from 'node:assert/strict';

import type { AnalyticsCampaignRow, CubeGroupRow } from './analytics';
import {
  aggregateDailyPnlByGranularity,
  buildDynamicPivotTree,
  computeCumulativeByStrategy,
} from './pivot-cube';

function makeCampaign(
  id: number,
  sessionDate: string,
  strategyCode: string,
  versionTag: string,
  netPnl: number,
  legsSpec: Array<{ exitName: string; netPnl: number; hourBucket: number }>
): AnalyticsCampaignRow {
  const hourBucket = legsSpec[0]?.hourBucket ?? 10;
  const hh = String(hourBucket).padStart(2, '0');
  const entryTime = `${sessionDate}T${hh}:15:00`;
  const exitTime = `${sessionDate}T${hh}:20:00`;

  return {
    id,
    sessionId: id * 10,
    externalUid: `verify-${id}`,
    sessionDate,
    instrument: 'MES 12-26',
    environment: 'PLAYBACK',
    accountId: 1,
    accountName: 'Playback101',
    strategyId: strategyCode === 'Tick610_DumboES' ? 1 : 2,
    strategyCode,
    strategyDisplayName: strategyCode,
    strategyVersionId: 1,
    versionTag,
    setupName: 'Dumbo',
    direction: 'LONG',
    entryTime,
    exitTime,
    hourBucket,
    totalQty: legsSpec.length,
    grossPnl: netPnl + 1.3 * legsSpec.length,
    commission: 1.3 * legsSpec.length,
    netPnl,
    maeMax: 15,
    mfeMax: 45,
    hasRawLog: false,
    hasNotes: false,
    tagsCount: 1,
    tags: ['Tendencia'],
    attachmentsCount: 0,
    legs: legsSpec.map((l, idx) => ({
      id: id * 100 + idx,
      campaignId: id,
      entryName: `Dumbo_Long_T${idx + 1}`,
      exitName: l.exitName,
      qty: 1,
      entryPrice: 6000,
      exitPrice: 6005,
      entryTime,
      exitTime,
      commission: 1.3,
      netPnl: l.netPnl,
      mae: 10,
      mfe: 30,
      bars: 5,
    })),
  };
}

function makeDailyRow(
  sessionId: number,
  date: string,
  strategyCode: string,
  versionTag: string,
  count: number,
  wins: number,
  netPnl: number,
  isZero = false
): CubeGroupRow {
  return {
    key: `session-${sessionId}`,
    label: date,
    count,
    wins,
    winRate: count > 0 ? (wins / count) * 100 : 0,
    profitFactorLabel: '1.50',
    netPnl,
    commission: count * 1.3,
    maeMax: count > 0 ? 15 : 0,
    mfeMax: count > 0 ? 45 : 0,
    sessionId,
    accountName: 'Playback101',
    environment: 'PLAYBACK',
    strategyCode,
    versionTag,
    instrument: 'MES 12-26',
    isZeroTradeDay: isZero,
    attachmentsCount: 0,
    hasNotes: false,
  };
}

function run() {
  const campaigns: AnalyticsCampaignRow[] = [
    makeCampaign(1, '2026-11-17', 'Tick610_DumboES', 'v5.4', 50, [
      { exitName: 'Exit_TP1', netPnl: 30, hourBucket: 10 },
      { exitName: 'Exit_TP2', netPnl: 20, hourBucket: 10 },
    ]),
    makeCampaign(2, '2026-12-28', 'Tick610_CascadaVegaES', 'v9.0', -20, [
      { exitName: 'Exit_SL1', netPnl: -20, hourBucket: 11 },
    ]),
    makeCampaign(3, '2027-01-05', 'Tick610_DumboES', 'v5.4', 40, [
      { exitName: 'Exit_TP1', netPnl: 40, hourBucket: 9 },
    ]),
  ];

  const dailyRows: CubeGroupRow[] = [
    makeDailyRow(10, '2026-11-17', 'Tick610_DumboES', 'v5.4', 1, 1, 50, false),
    makeDailyRow(
      11,
      '2026-11-18',
      'Tick610_CascadaVegaES',
      'v9.0',
      0,
      0,
      0,
      true
    ),
    makeDailyRow(
      20,
      '2026-12-28',
      'Tick610_CascadaVegaES',
      'v9.0',
      1,
      0,
      -20,
      false
    ),
    makeDailyRow(30, '2027-01-05', 'Tick610_DumboES', 'v5.4', 1, 1, 40, false),
  ];

  // 1. Verificar jerarquía temporal estricta nivel por nivel (Anual -> Semestral -> Trimestral -> Mensual -> Semanal -> Diaria)
  const yearTree = buildDynamicPivotTree({
    levels: ['time'],
    timeGranularity: 'yearly',
    campaigns,
    dailyRows,
  });

  assert.equal(yearTree.length, 2);
  assert.equal(yearTree[0].label, '2027');
  assert.equal(yearTree[0].levelBadge, 'Año');
  assert.equal(yearTree[1].label, '2026');
  assert.equal(yearTree[1].netPnl, 30); // 50 + (-20) + 0
  assert.equal(yearTree[1].zeroTradeDays, 1);

  const sem2026 = yearTree[1].children;
  assert.equal(sem2026.length, 1);
  assert.equal(sem2026[0].levelBadge, 'Semestre');

  const q2026 = sem2026[0].children;
  assert.equal(q2026.length, 1);
  assert.equal(q2026[0].levelBadge, 'Trimestre');

  const monthsQ4 = q2026[0].children;
  assert.equal(monthsQ4.length, 2); // Dic y Nov
  assert.equal(monthsQ4[0].levelBadge, 'Mes');

  const weeksNov = monthsQ4[1].children;
  assert.equal(weeksNov.length, 1);
  assert.equal(weeksNov[0].levelBadge, 'Semana');
  assert.equal(weeksNov[0].netPnl, 50);
  assert.equal(weeksNov[0].zeroTradeDays, 1);

  const sessionsNov = weeksNov[0].children;
  assert.equal(sessionsNov.length, 2); // 17 active + 18 $0.00
  assert.equal(sessionsNov[0].levelBadge, 'Sesión');

  // 2. Verificar ordenamiento semanal entre años (2027-W01 debe quedar arriba de 2026-W53/W47)
  const weeklyMultiPivot = buildDynamicPivotTree({
    levels: ['time', 'strategy_version'],
    timeGranularity: 'weekly',
    campaigns,
    dailyRows,
  });
  assert.ok(weeklyMultiPivot[0].sortKey?.startsWith('2027-'));
  assert.ok(weeklyMultiPivot[1].sortKey?.startsWith('2026-'));

  // 3. Verificar cubo combinado Tiempo (Mensual) -> Estrategia + Versión
  const monthByStrategy = buildDynamicPivotTree({
    levels: ['time', 'strategy_version'],
    timeGranularity: 'monthly',
    campaigns,
    dailyRows,
  });
  const novNode = monthByStrategy.find((n) => n.sortKey === '2026-11');
  assert.ok(novNode, 'Debe existir nodo de noviembre 2026');
  assert.equal(novNode.children.length, 2); // Dumbo (50) + Cascada ($0.00)
  const cascadaNov = novNode.children.find((c) =>
    c.label.includes('Tick610_CascadaVegaES')
  );
  assert.ok(cascadaNov);
  assert.equal(cascadaNov.zeroTradeDays, 1);
  assert.equal(cascadaNov.netPnl, 0);

  // 4. Verificar cubo de 3 niveles cruzando campaña -> pata (exit_name) -> hora
  const threeLevelLegs = buildDynamicPivotTree({
    levels: ['strategy_version', 'exit_name', 'hour_block'],
    timeGranularity: 'daily',
    campaigns,
    dailyRows,
  });
  const dumboNode = threeLevelLegs.find((n) =>
    n.label.includes('Tick610_DumboES')
  );
  assert.ok(dumboNode);
  assert.equal(dumboNode.netPnl, 90);
  assert.equal(dumboNode.isLegLevel, false);

  const sumExitLegs = dumboNode.children.reduce((acc, c) => acc + c.netPnl, 0);
  assert.equal(sumExitLegs, 90);
  assert.ok(dumboNode.children.every((c) => c.isLegLevel));

  const exitTp1 = dumboNode.children.find((c) => c.label === 'Exit_TP1');
  assert.ok(exitTp1);
  assert.equal(exitTp1.children.length, 2); // 09:00-10:00 (40) y 10:00-11:00 (30)
  assert.equal(
    exitTp1.children.reduce((acc, h) => acc + h.netPnl, 0),
    70
  );

  // 5. Verificar matchedCampaigns en hojas (drill-down por etiqueta y por motivo de salida)
  const tagNodes = buildDynamicPivotTree({
    levels: ['tag'],
    timeGranularity: 'daily',
    campaigns,
    dailyRows,
  });
  const tendenciaNode = tagNodes.find((n) => n.label === '#Tendencia');
  assert.ok(tendenciaNode);
  assert.equal(tendenciaNode.matchedCampaigns?.length, 3);
  assert.equal(tendenciaNode.matchedCampaigns?.[0].id, 1);
  assert.equal(tendenciaNode.matchedCampaigns?.[2].id, 3);

  const hourLeaves = exitTp1.children;
  assert.equal(hourLeaves[0].matchedCampaigns?.length, 1);

  // 6. Verificar Acumulado cronológico independiente por estrategia (invariante al orden de entrada)
  const reversedCampaigns = [...campaigns].reverse();
  const cumMap = computeCumulativeByStrategy(reversedCampaigns);
  assert.equal(cumMap.get(1), 50); // Dumbo 1: +50
  assert.equal(cumMap.get(2), -20); // Cascada 1: -20
  assert.equal(cumMap.get(3), 90); // Dumbo 2: 50 + 40 = 90

  // 7. Verificar aggregateDailyPnlByGranularity (mensual y anual)
  const sampleDaily = [
    { date: '2026-11-17', netPnl: 50, campaigns: 1, isZeroTradeOnly: false },
    { date: '2026-11-18', netPnl: 0, campaigns: 0, isZeroTradeOnly: true },
    { date: '2026-12-28', netPnl: -20, campaigns: 1, isZeroTradeOnly: false },
    { date: '2027-01-05', netPnl: 40, campaigns: 1, isZeroTradeOnly: false },
  ];
  const monthlyChart = aggregateDailyPnlByGranularity(sampleDaily, 'monthly');
  assert.equal(monthlyChart.length, 3);
  assert.equal(monthlyChart[0].activeDays, 1);
  assert.equal(monthlyChart[0].zeroTradeDays, 1);
  assert.equal(monthlyChart[0].cumulativePeriodPnl, 50);
  assert.equal(monthlyChart[1].cumulativePeriodPnl, 30);
  assert.equal(monthlyChart[2].cumulativePeriodPnl, 70);

  const yearlyChart = aggregateDailyPnlByGranularity(sampleDaily, 'yearly');
  assert.equal(yearlyChart.length, 2);
  assert.equal(yearlyChart[0].label, '2026');
  assert.equal(yearlyChart[0].netPnl, 30);
  assert.equal(yearlyChart[1].cumulativePeriodPnl, 70);

  // 8. Verificar que al filtrar por etiqueta/motivo en el cubo solo aparezca la etiqueta/motivo filtrado (sin co-etiquetas)
  const multiTagCampaigns: AnalyticsCampaignRow[] = [
    {
      ...campaigns[0],
      tags: ['vela5-color-contra', 'midline-en-contra', 'revisar'],
    },
    {
      ...campaigns[2],
      tags: ['vela5-color-contra', 'tendencia'],
    },
  ];
  const filteredTagTree = buildDynamicPivotTree({
    levels: ['tag'],
    timeGranularity: 'daily',
    campaigns: multiTagCampaigns,
    dailyRows: [],
    activeFilterTag: '#vela5-color-contra',
  });
  assert.equal(filteredTagTree.length, 1);
  assert.equal(filteredTagTree[0].label, '#vela5-color-contra');
  assert.equal(filteredTagTree[0].count, 2);
  assert.equal(filteredTagTree[0].matchedCampaigns?.length, 2);

  const filteredExitTree = buildDynamicPivotTree({
    levels: ['exit_name'],
    timeGranularity: 'daily',
    campaigns: [campaigns[0]],
    dailyRows: [],
    activeFilterExitName: 'Exit_TP1',
  });
  assert.equal(filteredExitTree.length, 1);
  assert.equal(filteredExitTree[0].label, 'Exit_TP1');

  console.log('✓ pivot-cube.verify.ts pasó todas las aserciones');
}

run();
