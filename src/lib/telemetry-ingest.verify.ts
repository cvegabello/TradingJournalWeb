import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { eq, like } from 'drizzle-orm';

import { db } from '@/db';
import { accounts, campaigns, sessions, strategies } from '@/db/schema';
import {
  getInboxDir,
  getInboxFailedDir,
  getInboxProcessedDir,
} from './storage';
import {
  ingestTelemetryPayload,
  processInboxDirectory,
} from './telemetry-ingest';

async function main() {
  console.log('--- Pruebas Contrato Telemetría Opción C (Fase 6) ---');

  const uid1 = `__verify_ingest_${Date.now()}_1`;
  const uid2 = `__verify_ingest_${Date.now()}_2`;

  // 1. Primer ingest sin rawLog/telemetry -> status: created
  const res1 = ingestTelemetryPayload({
    schemaVersion: '1.0',
    account: { name: '__VerifyIngestAcc', type: 'PLAYBACK' },
    strategy: { codeName: '__VerifyIngestStrat', version: '9.0' },
    session: {
      date: '2026-12-04',
      instrument: 'MES 12-26',
      environment: 'PLAYBACK',
      parameters: { Contracts: 2, RatchetEmaMinSlopeThreshold: 0.01 },
    },
    campaign: {
      externalUid: uid1,
      setupName: 'Ratchet',
      direction: 'SHORT',
      entryTime: '2026-12-04T09:35:23-05:00',
      exitTime: '2026-12-04T09:42:10-05:00',
      legs: [
        {
          entryName: 'Ratchet_Short_C1',
          exitName: 'Profit target',
          qty: 1,
          entryPrice: 7375.75,
          exitPrice: 7371.25,
          entryTime: '2026-12-04T09:35:23-05:00',
          exitTime: '2026-12-04T09:35:32-05:00',
          netPnl: 21.2,
          commission: 1.3,
          bars: 2,
          mae: 0.0,
          mfe: 26.25,
        },
      ],
    },
  });
  assert.equal(res1.status, 'created');
  console.log('✓ Ingesta inicial validada y auto-registrada');

  // 2. Re-ingesta con telemetry + rawLog -> status: enriched (sin duplicar)
  const res2 = ingestTelemetryPayload({
    schemaVersion: '1.0',
    account: { name: '__VerifyIngestAcc', type: 'PLAYBACK' },
    strategy: { codeName: '__VerifyIngestStrat', version: '9.0' },
    session: {
      date: '2026-12-04',
      instrument: 'MES 12-26',
      environment: 'PLAYBACK',
    },
    campaign: {
      externalUid: uid1,
      setupName: 'Ratchet',
      direction: 'SHORT',
      entryTime: '2026-12-04T09:35:23-05:00',
      exitTime: '2026-12-04T09:42:10-05:00',
      telemetry: { swingDepthPercent: 42.1, emaSlope: -0.031 },
      rawLog: '12/4/2026 9:35:23 AM - [CASCADA_VEGA v9.0] Profundidad 42.1%',
      legs: [
        {
          entryName: 'Ratchet_Short_C1',
          exitName: 'Profit target',
          qty: 1,
          entryPrice: 7375.75,
          exitPrice: 7371.25,
          entryTime: '2026-12-04T09:35:23-05:00',
          exitTime: '2026-12-04T09:35:32-05:00',
          netPnl: 21.2,
          commission: 1.3,
          bars: 2,
          mae: 0.0,
          mfe: 26.25,
        },
      ],
    },
  });
  assert.equal(res2.status, 'enriched');

  const enrichedCamp = db
    .select()
    .from(campaigns)
    .where(eq(campaigns.externalUid, uid1))
    .get();
  assert.ok(enrichedCamp?.rawLog?.includes('CASCADA_VEGA'));
  assert.equal(enrichedCamp?.entryTime, '2026-12-04T09:35:23');

  // 3. Tercera ingesta idéntica -> status: skipped
  const res3 = ingestTelemetryPayload({
    schemaVersion: '1.0',
    account: { name: '__VerifyIngestAcc', type: 'PLAYBACK' },
    strategy: { codeName: '__VerifyIngestStrat', version: '9.0' },
    session: {
      date: '2026-12-04',
      instrument: 'MES 12-26',
      environment: 'PLAYBACK',
    },
    campaign: {
      externalUid: uid1,
      setupName: 'Ratchet',
      direction: 'SHORT',
      entryTime: '2026-12-04T09:35:23-05:00',
      exitTime: '2026-12-04T09:42:10-05:00',
      telemetry: { swingDepthPercent: 42.1 },
      rawLog: '12/4/2026 9:35:23 AM - [CASCADA_VEGA v9.0] Profundidad 42.1%',
      legs: [
        {
          entryName: 'Ratchet_Short_C1',
          exitName: 'Profit target',
          qty: 1,
          entryPrice: 7375.75,
          exitPrice: 7371.25,
          entryTime: '2026-12-04T09:35:23-05:00',
          exitTime: '2026-12-04T09:35:32-05:00',
          netPnl: 21.2,
          commission: 1.3,
          bars: 2,
          mae: 0.0,
          mfe: 26.25,
        },
      ],
    },
  });
  assert.equal(res3.status, 'skipped');
  console.log('✓ Enriquecimiento no destructivo e idempotencia verificados');

  // 4. Carpeta Inbox (1 válido -> processed/, 1 inválido -> failed/)
  const validName = `__verify_ok_${Date.now()}.json`;
  const badName = `__verify_bad_${Date.now()}.json`;
  const inboxDir = getInboxDir();

  fs.writeFileSync(
    path.join(inboxDir, validName),
    JSON.stringify({
      schemaVersion: '1.0',
      account: { name: '__VerifyIngestAcc', type: 'PLAYBACK' },
      strategy: { codeName: '__VerifyIngestStrat', version: '9.0' },
      session: {
        date: '2026-12-04',
        instrument: 'MES 12-26',
        environment: 'PLAYBACK',
      },
      campaign: {
        externalUid: uid2,
        setupName: 'Ratchet',
        direction: 'LONG',
        entryTime: '2026-12-04T10:15:00-05:00',
        exitTime: '2026-12-04T10:18:00-05:00',
        legs: [
          {
            entryName: 'Ratchet_Long_C1',
            exitName: 'Profit target',
            qty: 1,
            entryPrice: 7370,
            exitPrice: 7375,
            entryTime: '2026-12-04T10:15:00-05:00',
            exitTime: '2026-12-04T10:18:00-05:00',
            netPnl: 23.7,
            commission: 1.3,
            bars: 3,
            mae: 1.25,
            mfe: 25.0,
          },
        ],
      },
    }),
    'utf8'
  );
  fs.writeFileSync(path.join(inboxDir, badName), '{"invalid": true}', 'utf8');

  const inboxSummary = processInboxDirectory();
  assert.ok(inboxSummary.processed >= 1);
  assert.ok(inboxSummary.failed >= 1);
  console.log('✓ Procesador de carpeta inbox/ (processed/ y failed/) verificado');

  // Limpieza de archivos y filas temporales
  for (const dir of [getInboxProcessedDir(), getInboxFailedDir()]) {
    for (const f of fs.readdirSync(dir)) {
      if (f.startsWith('__verify_')) {
        fs.unlinkSync(path.join(dir, f));
      }
    }
  }

  db.transaction((tx) => {
    const acc = tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.name, '__VerifyIngestAcc'))
      .get();
    if (acc) {
      tx.delete(sessions).where(eq(sessions.accountId, acc.id)).run();
      tx.delete(accounts).where(eq(accounts.id, acc.id)).run();
    }
    tx.delete(strategies)
      .where(like(strategies.codeName, '__VerifyIngestStrat%'))
      .run();
  });

  console.log('Todas las pruebas de Fase 6 pasaron correctamente.');
}

main().catch((err) => {
  console.error('Error en verificación Fase 6:', err);
  process.exit(1);
});
