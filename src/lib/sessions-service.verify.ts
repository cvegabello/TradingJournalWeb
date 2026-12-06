import assert from 'node:assert/strict';
import fs from 'node:fs';
import { eq, like } from 'drizzle-orm';

import { db } from '@/db';
import { accounts, attachments, campaigns, strategies } from '@/db/schema';
import { commitImportedBatches } from './import-service';
import { parseNt8WorkbookBuffer } from './nt8-parser';
import { deleteSessionsByIds, listLoadedSessions } from './sessions-service';
import { buildMediaRelativePath, resolveSafeMediaPath } from './storage';

async function main() {
  console.log('--- Verificación Historial y Borrado Masivo de Sesiones ---');

  const csv = [
    'Trade number,Instrument,Account,Strategy,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time,Entry name,Exit name,Profit,Cum. net profit,Commission,Clearing Fee,Exchange Fee,IP Fee,NFA Fee,MAE,MFE,ETD,Bars',
    '1,MES 12-26,__VerifyDelAcc,__VerifyDelStrat,Short,1,7369.00,7357.50,2026-11-17 10:40:30,2026-11-17 10:41:27,Dumbo_Short_T1,Exit_Dumbo_TP_T1,$56.20,$56.20,$1.30,$0.00,$0.00,$0.00,$0.00,$2.50,$62.50,$6.30,11',
  ].join('\n');

  const parsed = parseNt8WorkbookBuffer(Buffer.from(csv, 'utf8'), 'delete_test.csv');
  commitImportedBatches(
    parsed.sessions.map((s) => ({
      accountName: s.accountName,
      strategyCode: s.strategyCode,
      instrument: s.instrument,
      sessionDate: s.sessionDate,
      environment: s.inferredEnvironment,
      sessionNotes: 'Archivo: delete_test.csv',
      campaigns: s.campaigns,
    }))
  );

  const loaded = listLoadedSessions();
  const target = loaded.find((s) => s.accountName === '__VerifyDelAcc');
  assert.ok(target, 'La sesión importada debe aparecer en listLoadedSessions');
  assert.equal(target.campaignCount, 1);
  assert.equal(target.legCount, 1);
  assert.equal(target.netPnl, 56.2);

  // Adjuntar imagen temporal a la campaña para verificar limpieza física en media/
  const camp = db
    .select()
    .from(campaigns)
    .where(eq(campaigns.sessionId, target.id))
    .get()!;
  const relPath = buildMediaRelativePath('png');
  const absPath = resolveSafeMediaPath(relPath);
  fs.writeFileSync(absPath, Buffer.from('fake-png-bytes'));

  db.insert(attachments)
    .values({
      campaignId: camp.id,
      filePath: relPath,
      originalName: 'test-delete.png',
      mimeType: 'image/png',
    })
    .run();

  const delRes = deleteSessionsByIds([target.id]);
  assert.equal(delRes.deletedSessions, 1);
  assert.equal(delRes.deletedCampaigns, 1);
  assert.equal(delRes.deletedMediaFiles, 1);
  assert.equal(fs.existsSync(absPath), false);

  // Limpiar cuenta y estrategia temporal del catálogo
  db.transaction((tx) => {
    tx.delete(accounts).where(eq(accounts.name, '__VerifyDelAcc')).run();
    tx.delete(strategies)
      .where(like(strategies.codeName, '__VerifyDelStrat%'))
      .run();
  });

  console.log('✓ Borrado en cascada (sesión + campaña + patas + imagen en disco) verificado');
}

main().catch((err) => {
  console.error('Error en verificación de sesiones:', err);
  process.exit(1);
});
