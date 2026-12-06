import { eq } from 'drizzle-orm';

import { db, getSqlite } from './index';
import {
  accounts,
  campaigns,
  sessions,
  strategies,
  strategyVersions,
  tradeLegs,
} from './schema';
import { getDataDir, getDbPath, getMediaDir } from '@/lib/storage';

/**
 * Script de verificación rápida (lectura y escritura en SQLite) sin dejar basura.
 */
async function main() {
  console.log('--- Verificación de SQLite y Almacenamiento Portable ---');
  console.log('DATA_DIR:', getDataDir());
  console.log('DB_PATH :', getDbPath());
  console.log('MEDIA   :', getMediaDir());

  const sqlite = getSqlite();
  const journalMode = sqlite.pragma('journal_mode', { simple: true });
  const foreignKeys = sqlite.pragma('foreign_keys', { simple: true });
  console.log('SQLite WAL mode:', journalMode, '| foreign_keys:', foreignKeys);

  const suffix = Date.now().toString();
  const insertedIds = db.transaction((tx) => {
    const acc = tx
      .insert(accounts)
      .values({
        traderId: 'default',
        name: `__verify_acc_${suffix}`,
        accountType: 'PLAYBACK',
        initialBalance: 50000,
      })
      .returning()
      .get();

    const strat = tx
      .insert(strategies)
      .values({
        traderId: 'default',
        codeName: `__verify_strat_${suffix}`,
        displayName: 'Estrategia Verificación',
      })
      .returning()
      .get();

    const ver = tx
      .insert(strategyVersions)
      .values({
        strategyId: strat.id,
        versionTag: '1.0-verify',
        isActive: true,
      })
      .returning()
      .get();

    const sess = tx
      .insert(sessions)
      .values({
        accountId: acc.id,
        strategyVersionId: ver.id,
        sessionDate: '2026-12-06',
        instrument: 'MES 12-26',
        environment: 'PLAYBACK',
      })
      .returning()
      .get();

    const camp = tx
      .insert(campaigns)
      .values({
        sessionId: sess.id,
        externalUid: `verify_${suffix}`,
        setupName: 'TestSetup',
        direction: 'SHORT',
        entryTime: '2026-12-06T10:00:00',
        exitTime: '2026-12-06T10:05:00',
        totalQty: 1,
        grossPnl: 27.5,
        commission: 1.3,
        netPnl: 26.2,
      })
      .returning()
      .get();

    tx.insert(tradeLegs)
      .values({
        campaignId: camp.id,
        entryName: 'Test_Short_C1',
        exitName: 'Profit target',
        qty: 1,
        entryPrice: 7360,
        exitPrice: 7354.5,
        entryTime: '2026-12-06T10:00:00',
        exitTime: '2026-12-06T10:05:00',
        netPnl: 26.2,
        commission: 1.3,
        bars: 5,
        mae: 2.5,
        mfe: 30.0,
      })
      .run();

    return { accId: acc.id, stratId: strat.id, sessId: sess.id, campId: camp.id };
  });

  const readBack = db
    .select()
    .from(campaigns)
    .where(eq(campaigns.id, insertedIds.campId))
    .get();

  if (!readBack || readBack.netPnl !== 26.2) {
    throw new Error('Error verificando lectura de campaña en SQLite.');
  }

  // Limpieza transaccional en orden inverso por restricciones FK
  db.transaction((tx) => {
    tx.delete(sessions).where(eq(sessions.id, insertedIds.sessId)).run();
    tx.delete(strategies).where(eq(strategies.id, insertedIds.stratId)).run();
    tx.delete(accounts).where(eq(accounts.id, insertedIds.accId)).run();
  });

  console.log('Lectura, escritura y limpieza transaccional verificadas con éxito.');
}

main().catch((err) => {
  console.error('Error en verificación DB:', err);
  process.exit(1);
});
