import assert from 'node:assert/strict';
import { eq, like } from 'drizzle-orm';

import { db } from '@/db';
import { accounts, campaigns, sessions, strategies, strategyVersions } from '@/db/schema';
import { queryAnalyticsDashboard } from './analytics';
import { commitImportedBatches } from './import-service';
import { parseNt8WorkbookBuffer } from './nt8-parser';

async function main() {
  console.log('--- Verificación Motor Analítico y Cubo (Fase 4) ---');

  const csv = [
    'Trade number,Instrument,Account,Strategy,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time,Entry name,Exit name,Profit,Cum. net profit,Commission,Clearing Fee,Exchange Fee,IP Fee,NFA Fee,MAE,MFE,ETD,Bars',
    '1,MES 12-26,__VerifyAnalyticsAcc,__VerifyAnalyticsStrat,Short,1,7369.00,7357.50,2026-11-17 10:40:30,2026-11-17 10:41:27,Dumbo_Short_T1,Exit_Dumbo_TP_T1,$56.20,$56.20,$1.30,$0.00,$0.00,$0.00,$0.00,$2.50,$62.50,$6.30,11',
    '2,MES 12-26,__VerifyAnalyticsAcc,__VerifyAnalyticsStrat,Short,1,7339.50,7343.00,2026-11-17 10:44:03,2026-11-17 10:44:16,Dumbo_Short_T4,Exit_Dumbo_SL_T4,($18.80),$37.40,$1.30,$0.00,$0.00,$0.00,$0.00,$21.25,$3.75,$22.55,4',
  ].join('\n');

  const parsed = parseNt8WorkbookBuffer(Buffer.from(csv, 'utf8'), 'analytics_test.csv');
  commitImportedBatches(
    parsed.sessions.map((s) => ({
      accountName: s.accountName,
      strategyCode: s.strategyCode,
      instrument: s.instrument,
      sessionDate: s.sessionDate,
      environment: s.inferredEnvironment,
      campaigns: s.campaigns,
    }))
  );

  const acc = db
    .select()
    .from(accounts)
    .where(eq(accounts.name, '__VerifyAnalyticsAcc'))
    .get()!;
  const strat = db
    .select()
    .from(strategies)
    .where(eq(strategies.codeName, '__VerifyAnalyticsStrat'))
    .get()!;
  const ver = db
    .select()
    .from(strategyVersions)
    .where(eq(strategyVersions.strategyId, strat.id))
    .get()!;

  // Insertar un día $0.00 asociado a la misma cuenta/estrategia
  db.insert(sessions)
    .values({
      accountId: acc.id,
      strategyVersionId: ver.id,
      sessionDate: '2026-11-18',
      instrument: 'MES 12-26',
      environment: 'SIM',
      isZeroTradeDay: true,
    })
    .run();

  // Asignar tags a una de las 2 campañas para validar filtro y cubo byTag
  const campRows = db
    .select()
    .from(campaigns)
    .innerJoin(sessions, eq(campaigns.sessionId, sessions.id))
    .where(eq(sessions.accountId, acc.id))
    .all();
  db.update(campaigns)
    .set({
      tagsJson: JSON.stringify(['tendencia', 'noticia-cpi']),
      traderNotes: 'Entrada limpia con 10.0tk de profundidad',
      rawLog: '10:40 - [DUMBO] OK',
    })
    .where(eq(campaigns.id, campRows[0].campaigns.id))
    .run();

  const res = queryAnalyticsDashboard({ accountId: acc.id });

  assert.equal(res.kpis.totalCampaigns, 2);
  assert.equal(res.kpis.netPnl, 37.4);
  assert.equal(res.kpis.winRate, 50);
  assert.equal(res.kpis.profitFactor, 2.99); // 56.20 / 18.80 = 2.9893 -> 2.99
  assert.equal(res.kpis.maxDrawdown, 18.8);
  assert.equal(res.kpis.activeDays, 1);
  assert.equal(res.kpis.zeroTradeDays, 1);
  assert.equal(res.kpis.expectancy, 18.7);
  assert.equal(res.cubes.byDate.length, 2);
  const activeDayRow = res.cubes.byDate.find((r) => !r.isZeroTradeDay)!;
  assert.equal(activeDayRow.accountName, '__VerifyAnalyticsAcc');
  assert.equal(activeDayRow.strategyCode, '__VerifyAnalyticsStrat');
  assert.ok(activeDayRow.sessionId && activeDayRow.sessionId > 0);
  assert.equal(res.cubes.byExitName.length, 2);
  assert.equal(res.cubes.byHourBlock.length, 1);
  assert.equal(res.cubes.byStrategyVersion.length, 1);
  assert.equal(res.cubes.byTag.length, 3); // #tendencia, #noticia-cpi, Sin etiqueta
  assert.ok(res.filterOptions.tags.includes('noticia-cpi'));
  assert.equal(res.cubes.timePeriods.monthly.length, 1);
  assert.equal(res.cubes.timePeriods.quarterly.length, 1);
  assert.equal(res.cubes.timePeriods.semiannual.length, 1);
  assert.equal(res.cubes.timePeriods.yearly.length, 1);
  assert.equal(res.cubes.timePeriods.monthly[0].key, '2026-11');
  assert.equal(res.cubes.timePeriods.quarterly[0].key, '2026-Q4');
  assert.equal(res.cubes.timePeriods.semiannual[0].key, '2026-S2');
  assert.equal(res.cubes.timePeriods.yearly[0].key, '2026');
  assert.equal(res.cubes.timePeriods.monthly[0].activeDays, 1);
  assert.equal(res.cubes.timePeriods.monthly[0].zeroTradeDays, 1);
  assert.equal(res.charts.comparativeEquity.points.length, 2);
  assert.equal(res.charts.comparativeEquity.points[1].Combinado, 37.4);

  const filteredByTag = queryAnalyticsDashboard({
    accountId: acc.id,
    tag: 'noticia-cpi',
  });
  assert.equal(filteredByTag.kpis.totalCampaigns, 1);
  assert.equal(filteredByTag.kpis.netPnl, 56.2);
  assert.equal(filteredByTag.campaigns[0].hasNotes, true);
  assert.equal(filteredByTag.campaigns[0].hasRawLog, true);

  const filteredByText = queryAnalyticsDashboard({
    accountId: acc.id,
    searchText: '10.0tk',
  });
  assert.equal(filteredByText.kpis.totalCampaigns, 1);
  assert.equal(filteredByText.kpis.netPnl, 56.2);

  console.log('✓ KPIs exactos (PnL, WinRate, PF, Expectancy, MaxDD, Días $0.00)');
  console.log('✓ 5 dimensiones del Cubo, filtro tag y búsqueda en notas/log verificados');

  // Limpieza
  db.transaction((tx) => {
    tx.delete(sessions).where(eq(sessions.accountId, acc.id)).run();
    tx.delete(accounts).where(eq(accounts.id, acc.id)).run();
    tx.delete(strategies)
      .where(like(strategies.codeName, '__VerifyAnalyticsStrat%'))
      .run();
  });
}

main().catch((err) => {
  console.error('Error en verificación Fase 4:', err);
  process.exit(1);
});
