import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { eq, like, or } from 'drizzle-orm';

import { db } from '@/db';
import { accounts, ingestLogs, sessions, strategies } from '@/db/schema';
import { SessionLockError } from './api-utils';
import { buildImportPreview, commitImportedBatches } from './import-service';
import {
  deriveSetupName,
  parseNt8DateTime,
  parseNt8Money,
  parseNt8WorkbookBuffer,
  recomputeSheetRange,
} from './nt8-parser';

async function main() {
  console.log('--- Pruebas Parser NT8 + Agrupación + Idempotencia ---');

  // 1. Montos negativos entre paréntesis
  assert.equal(parseNt8Money('($78.90)'), -78.9);
  assert.equal(parseNt8Money('($18.80)'), -18.8);
  assert.equal(parseNt8Money('-$22.55'), -22.55);
  assert.equal(parseNt8Money('$56.20'), 56.2);
  console.log('✓ Montos monetarios NT8 (negativos y positivos)');

  // 2. Fechas seriales Excel OADate y strings US/ISO
  const oa = parseNt8DateTime(46343.4708796296);
  assert.equal(oa.iso, '2026-11-17T11:18:04');
  assert.equal(parseNt8DateTime('11/17/2026 11:18:04 AM').iso, '2026-11-17T11:18:04');
  assert.equal(parseNt8DateTime('11/17/2026 02:05:09 PM').iso, '2026-11-17T14:05:09');
  assert.equal(parseNt8DateTime('2026-11-17 10:40:30').iso, '2026-11-17T10:40:30');
  console.log('✓ Fechas OADate y strings NT8');

  // 3. Setup name
  assert.equal(deriveSetupName('Ratchet_Long_C1'), 'Ratchet');
  assert.equal(deriveSetupName('Dumbo_Short_T1'), 'Dumbo');
  console.log('✓ Derivación de setup_name');

  // 4. CSV real enviado por el usuario (Tick610_DumboES, 7 filas)
  const sampleCsv = [
    'Trade number,Instrument,Account,Strategy,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time,Entry name,Exit name,Profit,Cum. net profit,Commission,Clearing Fee,Exchange Fee,IP Fee,NFA Fee,MAE,MFE,ETD,Bars',
    '1,MES 12-26,Playback101,Tick610_DumboES,Short,1,7369.00,7357.50,2026-11-17 10:40:30,2026-11-17 10:41:27,Dumbo_Short_T1,Exit_Dumbo_TP_T1,$56.20,$56.20,$1.30,$0.00,$0.00,$0.00,$0.00,$2.50,$62.50,$6.30,11',
    '2,MES 12-26,Playback101,Tick610_DumboES,Short,1,7353.50,7348.00,2026-11-17 10:41:43,2026-11-17 10:42:57,Dumbo_Short_T2,Exit_Dumbo_TP_T2,$26.20,$82.40,$1.30,$0.00,$0.00,$0.00,$0.00,$18.75,$28.75,$2.55,14',
    '3,MES 12-26,Playback101,Tick610_DumboES,Short,1,7344.00,7339.50,2026-11-17 10:43:14,2026-11-17 10:43:45,Dumbo_Short_T3,Exit_Dumbo_TP_T3,$21.20,$103.60,$1.30,$0.00,$0.00,$0.00,$0.00,$21.25,$23.75,$2.55,6',
    '4,MES 12-26,Playback101,Tick610_DumboES,Short,1,7339.50,7343.00,2026-11-17 10:44:03,2026-11-17 10:44:16,Dumbo_Short_T4,Exit_Dumbo_SL_T4,($18.80),$84.80,$1.30,$0.00,$0.00,$0.00,$0.00,$21.25,$3.75,$22.55,4',
    '5,MES 12-26,Playback101,Tick610_DumboES,Short,1,7335.50,7324.00,2026-11-17 10:46:32,2026-11-17 10:47:47,Dumbo_Short_T1,Exit_Dumbo_TP_T1,$56.20,$141.00,$1.30,$0.00,$0.00,$0.00,$0.00,$6.25,$58.75,$2.55,15',
    '6,MES 12-26,Playback101,Tick610_DumboES,Short,1,7322.25,7326.50,2026-11-17 10:48:02,2026-11-17 10:49:27,Dumbo_Short_T2,Exit_Dumbo_SL_T2,($22.55),$118.45,$1.30,$0.00,$0.00,$0.00,$0.00,$46.25,$11.25,$33.80,19',
    '7,MES 12-26,Playback101,Tick610_DumboES,Short,1,7315.25,7316.25,2026-11-17 10:51:32,2026-11-17 10:55:50,Dumbo_Short_T1,Exit_Dumbo_SL_T1,($6.30),$112.15,$1.30,$0.00,$0.00,$0.00,$0.00,$40.00,$36.25,$42.55,44',
  ].join('\n');

  const csvResult = parseNt8WorkbookBuffer(
    Buffer.from(sampleCsv, 'utf8'),
    'dumbo_sample.csv'
  );
  assert.equal(csvResult.totalRowsRead, 7);
  assert.equal(csvResult.sessions.length, 1);
  assert.equal(csvResult.sessions[0].campaigns.length, 7);
  assert.equal(csvResult.sessions[0].totalNetPnl, 112.15);
  assert.equal(csvResult.sessions[0].campaigns[0].setupName, 'Dumbo');
  console.log('✓ Parseo completo de CSV real Tick610_DumboES ($112.15)');

  // 5. Workbook .xlsx en memoria con campaña multi-pata _C1/_C2 y fecha OADate
  const multiLegRows = [
    {
      'Trade number': 10,
      Instrument: 'MES 12-26',
      Account: '__TestVerifyAccount',
      Strategy: '__TestVerifyStrategy',
      'Market pos.': 'Long',
      Qty: 1,
      'Entry price': 7350.0,
      'Exit price': 7355.0,
      'Entry time': 46343.4708796296,
      'Exit time': 46343.4722222222,
      'Entry name': 'Ratchet_Long_C1',
      'Exit name': 'Profit target',
      Profit: '$23.70',
      Commission: '$1.30',
      MAE: '$5.00',
      MFE: '$26.25',
      Bars: 4,
    },
    {
      'Trade number': 11,
      Instrument: 'MES 12-26',
      Account: '__TestVerifyAccount',
      Strategy: '__TestVerifyStrategy',
      'Market pos.': 'Long',
      Qty: 1,
      'Entry price': 7350.0,
      'Exit price': 7345.0,
      'Entry time': 46343.4708912037, // ~1s después (fill parcial)
      'Exit time': 46343.475,
      'Entry name': 'Ratchet_Long_C2',
      'Exit name': 'AbortoCuna',
      Profit: '($26.30)',
      Commission: '$1.30',
      MAE: '$27.50',
      MFE: '$12.50',
      Bars: 9,
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(multiLegRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Trades');
  const xlsxBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

  // Verificar que recomputeSheetRange corrige el bug de NT8 (<dimension ref="A1:J..."/> truncado)
  ws['!ref'] = 'A1:J3';
  recomputeSheetRange(ws);
  assert.equal(ws['!ref'], 'A1:Q3');

  const xlsxResult = parseNt8WorkbookBuffer(xlsxBuffer, 'cascada_verify.xlsx');
  assert.equal(xlsxResult.sessions.length, 1);
  assert.equal(xlsxResult.sessions[0].campaigns.length, 1);
  const camp = xlsxResult.sessions[0].campaigns[0];
  assert.equal(camp.setupName, 'Ratchet');
  assert.equal(camp.totalQty, 2);
  assert.equal(camp.legs.length, 2);
  assert.equal(camp.netPnl, -2.6);
  assert.equal(camp.commission, 2.6);
  assert.equal(camp.grossPnl, 0);
  assert.equal(camp.maeMax, 27.5);
  assert.equal(camp.mfeMax, 26.25);
  console.log('✓ Agrupación multi-pata _C1/_C2 en XLSX con OADate');

  const cleanupTestRows = () => {
    db.transaction((tx) => {
      const testAcc = tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.name, '__TestVerifyAccount'))
        .get();
      if (testAcc) {
        tx.delete(sessions).where(eq(sessions.accountId, testAcc.id)).run();
        tx.delete(accounts).where(eq(accounts.id, testAcc.id)).run();
      }
      tx.delete(strategies)
        .where(like(strategies.codeName, '__TestVerifyStrategy%'))
        .run();
      tx.delete(ingestLogs)
        .where(
          or(
            eq(ingestLogs.accountName, '__TestVerifyAccount'),
            like(ingestLogs.strategyVersion, '__TestVerifyStrategy%')
          )!
        )
        .run();
    });
  };

  cleanupTestRows();

  try {
    // 6. Candado de sesión e idempotencia end-to-end en SQLite (commit x2)
    const preview1 = buildImportPreview([xlsxResult]);
    assert.equal(preview1.summary.newCampaigns, 1);
    assert.equal(preview1.summary.duplicateCampaigns, 0);
    assert.equal(preview1.batches[0]?.isSessionLocked, false);

    const commit1 = commitImportedBatches(
      preview1.batches.map((b) => ({
        fileName: b.fileName,
        accountName: b.accountName,
        strategyCode: b.strategyCode,
        instrument: b.instrument,
        sessionDate: b.sessionDate,
        environment: b.inferredEnvironment,
        campaigns: b.campaigns,
      }))
    );
    assert.equal(commit1.insertedCampaigns, 1);
    assert.equal(commit1.insertedLegs, 2);
    assert.equal(commit1.skippedDuplicates, 0);

    const preview2 = buildImportPreview([xlsxResult]);
    assert.equal(preview2.summary.newCampaigns, 0);
    assert.equal(preview2.summary.duplicateCampaigns, 1);
    assert.equal(preview2.batches[0]?.isSessionLocked, true);

    assert.throws(
      () =>
        commitImportedBatches(
          preview2.batches.map((b) => ({
            fileName: b.fileName,
            accountName: b.accountName,
            strategyCode: b.strategyCode,
            instrument: b.instrument,
            sessionDate: b.sessionDate,
            environment: b.inferredEnvironment,
            campaigns: b.campaigns,
          }))
        ),
      SessionLockError
    );
    console.log('✓ Re-importación duplicada bloqueada por candado de sesión (409)');
  } finally {
    cleanupTestRows();
  }

  console.log('Todas las verificaciones de Fase 3 pasaron correctamente.');
}

main().catch((err) => {
  console.error('Error en verificación Fase 3:', err);
  process.exit(1);
});
