import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { eq, like, or } from 'drizzle-orm';

import { POST as ingestPostHandler } from '@/app/api/ingest/route';
import { db } from '@/db';
import {
  accounts,
  campaigns,
  ingestLogs,
  sessions,
  strategies,
} from '@/db/schema';
import { SessionLockError } from './api-utils';
import { commitImportedBatches } from './import-service';
import { purgeExpiredIngestLogs } from './ingest-logs';
import {
  getInboxDir,
  getInboxFailedDir,
  getInboxProcessedDir,
} from './storage';
import {
  ingestTelemetryPayload,
  processInboxDirectory,
  syncInboxOnStartup,
} from './telemetry-ingest';

function buildPayload(opts: {
  accountName: string;
  date: string;
  externalUid: string;
  runId?: string;
  sealSession?: boolean;
  includeCampaign?: boolean;
  netPnl?: number;
  notes?: string;
  transportNote?: string;
  telemetry?: Record<string, unknown>;
  rawLog?: string;
}) {
  return {
    schemaVersion: '1.0' as const,
    account: { name: opts.accountName, type: 'PLAYBACK' as const },
    strategy: { codeName: '__VerifyIngestStrat', version: '9.0' },
    session: {
      date: opts.date,
      instrument: 'MES 12-26',
      environment: 'PLAYBACK' as const,
      parameters: { Contracts: 2, RatchetEmaMinSlopeThreshold: 0.01 },
      ...(opts.runId ? { runId: opts.runId } : {}),
      ...(opts.sealSession !== undefined ? { sealSession: opts.sealSession } : {}),
      ...(opts.notes ? { notes: opts.notes } : {}),
      ...(opts.transportNote ? { transportNote: opts.transportNote } : {}),
    },
    ...(opts.includeCampaign === false
      ? {}
      : {
          campaign: {
            externalUid: opts.externalUid,
            setupName: 'Ratchet',
            direction: 'SHORT' as const,
            entryTime: `${opts.date}T09:35:23-05:00`,
            exitTime: `${opts.date}T09:42:10-05:00`,
            ...(opts.telemetry ? { telemetry: opts.telemetry } : {}),
            ...(opts.rawLog ? { rawLog: opts.rawLog } : {}),
            legs: [
              {
                entryName: 'Ratchet_Short_C1',
                exitName: 'Profit target',
                qty: 1,
                entryPrice: 7375.75,
                exitPrice: 7371.25,
                entryTime: `${opts.date}T09:35:23-05:00`,
                exitTime: `${opts.date}T09:42:10-05:00`,
                netPnl: opts.netPnl ?? 21.2,
                commission: 1.3,
                bars: 2,
                mae: 0.0,
                mfe: 26.25,
              },
            ],
          },
        }),
  };
}

async function main() {
  console.log('--- Pruebas Contrato Telemetría Opción C + Candado + Logs ---');

  const tag = Date.now().toString();
  const uid1 = `__verify_ingest_${tag}_1`;
  const uid2 = `__verify_ingest_${tag}_2`;
  const uidRunA1 = `__verify_run_${tag}_a1`;
  const uidRunA2 = `__verify_run_${tag}_a2`;
  const uidRunA3 = `__verify_run_${tag}_a3`;
  const uidRunB1 = `__verify_run_${tag}_b1`;
  const uidLive1 = `__verify_live_${tag}_1`;

  // 1. Pruebas base de enriquecimiento e idempotencia (modo legacy sin runId)
  const res1 = ingestTelemetryPayload(
    buildPayload({
      accountName: '__VerifyIngestAcc',
      date: '2026-12-04',
      externalUid: uid1,
    })
  );
  assert.equal(res1.status, 'created');
  console.log('✓ Ingesta inicial validada y auto-registrada');

  const res2 = ingestTelemetryPayload(
    buildPayload({
      accountName: '__VerifyIngestAcc',
      date: '2026-12-04',
      externalUid: uid1,
      telemetry: { swingDepthPercent: 42.1, emaSlope: -0.031 },
      rawLog: '12/4/2026 9:35:23 AM - [CASCADA_VEGA v9.0] Profundidad 42.1%',
    })
  );
  assert.equal(res2.status, 'enriched');

  const enrichedCamp = db
    .select()
    .from(campaigns)
    .where(eq(campaigns.externalUid, uid1))
    .get();
  assert.ok(enrichedCamp?.rawLog?.includes('CASCADA_VEGA'));
  assert.equal(enrichedCamp?.entryTime, '2026-12-04T09:35:23');

  const res3 = ingestTelemetryPayload(
    buildPayload({
      accountName: '__VerifyIngestAcc',
      date: '2026-12-04',
      externalUid: uid1,
      telemetry: { swingDepthPercent: 42.1 },
      rawLog: '12/4/2026 9:35:23 AM - [CASCADA_VEGA v9.0] Profundidad 42.1%',
    })
  );
  assert.equal(res3.status, 'skipped');
  console.log('✓ Enriquecimiento no destructivo e idempotencia verificados');

  // 2. Carpeta Inbox (1 válido -> processed/, 1 inválido -> failed/ + log FAIL)
  const validName = `__verify_ok_${tag}.json`;
  const badName = `__verify_bad_${tag}.json`;
  const inboxDir = getInboxDir();

  fs.writeFileSync(
    path.join(inboxDir, validName),
    JSON.stringify(
      buildPayload({
        accountName: '__VerifyIngestAcc',
        date: '2026-12-04',
        externalUid: uid2,
        transportNote: 'Reintento offline vía Inbox',
      })
    ),
    'utf8'
  );
  fs.writeFileSync(
    path.join(inboxDir, badName),
    JSON.stringify({
      account: { name: '__VerifyIngestAcc' },
      strategy: { codeName: '__VerifyIngestStrat', version: '9.0' },
      invalid: true,
    }),
    'utf8'
  );

  const inboxSummary = processInboxDirectory();
  assert.ok(inboxSummary.processed >= 1);
  assert.ok(inboxSummary.failed >= 1);
  assert.equal(
    fs.existsSync(path.join(inboxDir, validName)),
    false,
    'El .json aceptado debe eliminarse de inbox/'
  );
  assert.equal(
    fs.existsSync(path.join(getInboxProcessedDir(), validName)),
    false,
    'El .json aceptado no debe acumularse en inbox/processed/'
  );
  const failedFilesMatched = fs
    .readdirSync(getInboxFailedDir())
    .filter((f) => f.startsWith(`__verify_bad_${tag}`));
  assert.ok(
    failedFilesMatched.length >= 2,
    'El .json fallido y su .error.txt deben quedar en inbox/failed/'
  );
  const badLog = db
    .select()
    .from(ingestLogs)
    .where(like(ingestLogs.sourceRef, `inbox/failed/__verify_bad_${tag}%`))
    .get();
  assert.ok(badLog, 'Debe existir fila FAIL en ingestLogs referenciando inbox/failed/');
  assert.equal(badLog.status, 'FAIL');
  assert.equal(badLog.origin, 'NT8_INBOX');
  assert.equal(
    syncInboxOnStartup(),
    null,
    'Si no quedan .json pendientes en inbox/, syncInboxOnStartup no hace nada'
  );
  console.log('✓ Procesador inbox/ (eliminación en éxito, failed/ + ingestLogs en error) verificado');

  // 3. Caso 1 requerido: Misma llave + mismo runId (Trade 1 -> Trade 2 -> sealSession -> Trade 3 rechazado)
  const runIdA = `runA_${tag}`;
  const t1 = ingestTelemetryPayload(
    buildPayload({
      accountName: '__VerifyIngestAcc',
      date: '2026-12-08',
      externalUid: uidRunA1,
      runId: runIdA,
      notes: 'Auto NT8 · Opción C',
    })
  );
  assert.equal(t1.status, 'created');

  const t2 = ingestTelemetryPayload(
    buildPayload({
      accountName: '__VerifyIngestAcc',
      date: '2026-12-08',
      externalUid: uidRunA2,
      runId: runIdA,
    })
  );
  assert.equal(t2.status, 'created');

  const sealRes = ingestTelemetryPayload(
    buildPayload({
      accountName: '__VerifyIngestAcc',
      date: '2026-12-08',
      externalUid: 'unused',
      runId: runIdA,
      sealSession: true,
      includeCampaign: false,
    })
  );
  assert.equal(sealRes.status, 'session_sealed');

  const sealedSess = db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sealRes.sessionId))
    .get();
  assert.equal(sealedSess?.isSealed, true);
  assert.equal(sealedSess?.isZeroTradeDay, false);
  assert.equal(sealedSess?.notes, 'Auto NT8 · Opción C');

  assert.throws(
    () =>
      ingestTelemetryPayload(
        buildPayload({
          accountName: '__VerifyIngestAcc',
          date: '2026-12-08',
          externalUid: uidRunA3,
          runId: runIdA,
        })
      ),
    SessionLockError
  );
  console.log('✓ Mismo runId (Trade 1 -> Trade 2 -> sellado -> bloqueo posterior) verificado');

  // 4. Caso 2 requerido: Misma llave + distinto runId y CSV duplicado -> rechaza 100% + FAIL log
  const runIdB = `runB_${tag}`;
  const runIdC = `runC_${tag}`;
  const openRes = ingestTelemetryPayload(
    buildPayload({
      accountName: '__VerifyIngestAcc',
      date: '2026-12-09',
      externalUid: uidRunB1,
      runId: runIdB,
    })
  );
  assert.equal(openRes.status, 'created');

  assert.throws(
    () =>
      ingestTelemetryPayload(
        buildPayload({
          accountName: '__VerifyIngestAcc',
          date: '2026-12-09',
          externalUid: `__verify_reject_${tag}_1`,
          runId: runIdC,
        })
      ),
    SessionLockError
  );

  const lockFailLog = db
    .select()
    .from(ingestLogs)
    .where(eq(ingestLogs.sourceRef, runIdC))
    .get();
  assert.ok(lockFailLog);
  assert.equal(lockFailLog.status, 'FAIL');

  // Intentar importar CSV duplicado sobre sesión ya existente -> HTTP 409 SessionLockError + log FAIL
  assert.throws(
    () =>
      commitImportedBatches([
        {
          fileName: `__verify_dup_${tag}.csv`,
          accountName: '__VerifyIngestAcc',
          strategyCode: '__VerifyIngestStrat',
          instrument: 'MES 12-26',
          sessionDate: '2026-12-09',
          environment: 'PLAYBACK',
          customVersionTag: '9.0',
          campaigns: [
            {
              externalUid: `__verify_csv_blocked_${tag}`,
              accountName: '__VerifyIngestAcc',
              strategyCode: '__VerifyIngestStrat',
              instrument: 'MES 12-26',
              setupName: 'Ratchet',
              direction: 'LONG',
              entryTime: '2026-12-09T11:00:00',
              exitTime: '2026-12-09T11:05:00',
              sessionDate: '2026-12-09',
              totalQty: 1,
              grossPnl: 25,
              commission: 1.3,
              netPnl: 23.7,
              maeMax: 2,
              mfeMax: 26,
              legs: [
                {
                  tradeNumber: '1',
                  entryName: 'Ratchet_Long_C1',
                  exitName: 'Profit target',
                  qty: 1,
                  entryPrice: 7370,
                  exitPrice: 7375,
                  entryTime: '2026-12-09T11:00:00',
                  exitTime: '2026-12-09T11:05:00',
                  netPnl: 23.7,
                  commission: 1.3,
                  bars: 3,
                  mae: 2,
                  mfe: 26,
                  externalUid: `__verify_csv_leg_${tag}`,
                },
              ],
            },
          ],
        },
      ]),
    SessionLockError
  );

  const csvFailLog = db
    .select()
    .from(ingestLogs)
    .where(eq(ingestLogs.sourceRef, `__verify_dup_${tag}.csv`))
    .get();
  assert.ok(csvFailLog);
  assert.equal(csvFailLog.status, 'FAIL');
  assert.equal(csvFailLog.origin, 'CSV_IMPORT');
  console.log('✓ Bloqueo por distinto runId y rechazo 100% de CSV duplicado verificados');

  // 5. Caso 3 requerido: Misma fecha/estrategia/versión en distinta cuenta -> permite ambas
  const diffAccRes = ingestTelemetryPayload(
    buildPayload({
      accountName: '__VerifyIngestAccLive',
      date: '2026-12-09',
      externalUid: uidLive1,
      runId: runIdC,
    })
  );
  assert.equal(diffAccRes.status, 'created');
  assert.notEqual(diffAccRes.sessionId, openRes.sessionId);
  console.log('✓ Misma fecha/estrategia/versión en distinta cuenta permitida sin conflicto');

  // 6. Caso 4 requerido: JSON corrupto HTTP + Zod inválido -> quedan registrados en ingestLogs como FAIL
  const badHttpReq = new Request('http://localhost/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: `{corrupt-json-${tag}`,
  });
  const badHttpRes = await ingestPostHandler(badHttpReq);
  assert.equal(badHttpRes.status, 400);

  const corruptLog = db
    .select()
    .from(ingestLogs)
    .where(like(ingestLogs.sourceRef, `%corrupt-json-${tag}%`))
    .get();
  assert.ok(corruptLog);
  assert.equal(corruptLog.status, 'FAIL');
  assert.equal(corruptLog.strategyVersion, 'Desconocida');
  assert.equal(corruptLog.accountName, 'Desconocida');

  const zodReq = new Request('http://localhost/api/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      schemaVersion: '1.0',
      account: { name: '__VerifyIngestAcc' },
      strategy: { codeName: '__VerifyIngestStrat', version: '9.0' },
      session: {
        date: '2026-12-10',
        instrument: 'MES 12-26',
        environment: 'PLAYBACK',
        runId: `zod_fail_${tag}`,
      },
    }),
  });
  const zodRes = await ingestPostHandler(zodReq);
  assert.equal(zodRes.status, 400);
  const zodLog = db
    .select()
    .from(ingestLogs)
    .where(eq(ingestLogs.sourceRef, `zod_fail_${tag}`))
    .get();
  assert.ok(zodLog);
  assert.equal(zodLog.status, 'FAIL');
  console.log('✓ Registro FAIL en ingestLogs para JSON corrupto y error Zod verificado');

  // 7. Caso 5 requerido: Purga automática de logs > 15 días
  const oldDateIso = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
  db.insert(ingestLogs)
    .values({
      loadedAt: oldDateIso,
      tradeTime: '2026-11-01',
      sessionDate: '2026-11-01',
      strategyVersion: '__VerifyOldStrat 1.0',
      accountName: '__VerifyIngestAcc',
      origin: 'NT8_HTTP',
      status: 'CARGADO',
      description: 'Log antiguo de prueba para purga >15 días',
      sourceRef: `__verify_old_${tag}`,
    })
    .run();

  const purgeRes = purgeExpiredIngestLogs(15);
  assert.ok(purgeRes.deletedCount >= 1);
  const stillThere = db
    .select()
    .from(ingestLogs)
    .where(eq(ingestLogs.sourceRef, `__verify_old_${tag}`))
    .get();
  assert.equal(stillThere, undefined);
  console.log('✓ Purga automática de logs > 15 días verificada');

  // Limpieza de archivos y filas temporales de prueba
  for (const dir of [getInboxProcessedDir(), getInboxFailedDir()]) {
    for (const f of fs.readdirSync(dir)) {
      if (f.startsWith('__verify_')) {
        fs.unlinkSync(path.join(dir, f));
      }
    }
  }

  db.transaction((tx) => {
    for (const accName of ['__VerifyIngestAcc', '__VerifyIngestAccLive']) {
      const acc = tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.name, accName))
        .get();
      if (acc) {
        tx.delete(sessions).where(eq(sessions.accountId, acc.id)).run();
        tx.delete(accounts).where(eq(accounts.id, acc.id)).run();
      }
    }
    tx.delete(strategies)
      .where(like(strategies.codeName, '__VerifyIngestStrat%'))
      .run();
    tx.delete(ingestLogs)
      .where(
        or(
          like(ingestLogs.accountName, '__Verify%'),
          like(ingestLogs.strategyVersion, '__Verify%'),
          like(ingestLogs.sourceRef, `%${tag}%`)
        )!
      )
      .run();
  });

  console.log('Todas las pruebas de integración NT8 + Candado + Logs pasaron correctamente.');
}

main().catch((err) => {
  console.error('Error en verificación telemetry-ingest:', err);
  process.exit(1);
});
