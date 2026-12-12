import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';

async function run() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-backup-verify-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tempRoot;

  try {
    // Importar dinámicamente después de fijar DATA_DIR para aislar completamente de data/ real
    const { closeDbConnection, getSqlite, db } = await import('@/db');
    const { accounts } = await import('@/db/schema');
    const {
      buildBackupZipBuffer,
      createBackupSnapshot,
      listBackupFiles,
      restoreFromZipBuffer,
      saveBackupConfig,
    } = await import('./backup-service');
    const { getMediaDir } = await import('./storage');

    // Crear tablas mínimas necesarias en la BD aislada temporal
    const sqlite = getSqlite();
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trader_id TEXT NOT NULL DEFAULT 'default',
        name TEXT NOT NULL,
        account_type TEXT NOT NULL DEFAULT 'SIM',
        initial_balance REAL NOT NULL DEFAULT 0,
        notes TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS strategies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trader_id TEXT NOT NULL DEFAULT 'default',
        code TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS strategy_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        strategy_id INTEGER NOT NULL,
        version_tag TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL,
        strategy_id INTEGER NOT NULL,
        strategy_version_id INTEGER NOT NULL,
        session_date TEXT NOT NULL,
        instrument TEXT NOT NULL,
        environment TEXT NOT NULL,
        is_zero_trade_day INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER NOT NULL,
        external_uid TEXT NOT NULL UNIQUE,
        setup_name TEXT NOT NULL,
        direction TEXT NOT NULL,
        entry_time TEXT NOT NULL,
        exit_time TEXT NOT NULL,
        total_qty INTEGER NOT NULL,
        gross_pnl REAL NOT NULL,
        commission REAL NOT NULL,
        net_pnl REAL NOT NULL,
        mae_max REAL NOT NULL,
        mfe_max REAL NOT NULL,
        hour_bucket INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    const now = new Date().toISOString();
    sqlite
      .prepare(
        "INSERT INTO accounts (trader_id, name, account_type, initial_balance, created_at) VALUES ('default', 'VerifyAcc', 'PLAYBACK', 0, ?)"
      )
      .run(now);
    sqlite
      .prepare(
        "INSERT INTO strategies (trader_id, code, display_name, created_at) VALUES ('default', 'VerifyStrat', 'VerifyStrat', ?)"
      )
      .run(now);
    sqlite
      .prepare(
        "INSERT INTO strategy_versions (strategy_id, version_tag, is_active, created_at) VALUES (1, 'v1.0', 1, ?)"
      )
      .run(now);
    sqlite
      .prepare(
        "INSERT INTO sessions (account_id, strategy_id, strategy_version_id, session_date, instrument, environment, is_zero_trade_day, created_at) VALUES (1, 1, 1, '2026-12-01', 'MES 12-26', 'PLAYBACK', 0, ?)"
      )
      .run(now);
    sqlite
      .prepare(
        "INSERT INTO campaigns (session_id, external_uid, setup_name, direction, entry_time, exit_time, total_qty, gross_pnl, commission, net_pnl, mae_max, mfe_max, hour_bucket, created_at) VALUES (1, 'uid-1', 'SetupTest', 'LONG', '2026-12-01T10:00:00', '2026-12-01T10:05:00', 1, 51.3, 1.3, 50.0, 5, 60, 10, ?)"
      )
      .run(now);

    // Crear imagen de prueba dentro de media/
    const sampleImgDir = path.join(getMediaDir(), '2026-12');
    fs.mkdirSync(sampleImgDir, { recursive: true });
    const sampleImgPath = path.join(sampleImgDir, 'test.png');
    fs.writeFileSync(sampleImgPath, Buffer.from('FAKE_PNG_BYTES'));

    // 1. Verificar empaquetado manual .zip con WAL checkpoint
    const packed = await buildBackupZipBuffer('manual');
    assert.ok(packed.buffer.length > 0);
    assert.equal(packed.mediaFilesCount, 1);
    const loadedZip = await JSZip.loadAsync(packed.buffer);
    assert.ok(loadedZip.file('journal.db'));
    assert.ok(loadedZip.file('media/2026-12/test.png'));
    assert.ok(loadedZip.file('manifest.json'));

    // 2. Verificar config y retención de snapshots
    const customDest = path.join(tempRoot, 'custom-dest');
    saveBackupConfig({
      enabled: true,
      dailyTime: '20:30',
      destinationDir: customDest,
      retentionCount: 2,
    });

    await createBackupSnapshot({ mode: 'manual' });
    await new Promise((r) => setTimeout(r, 1050));
    await createBackupSnapshot({ mode: 'manual' });
    await new Promise((r) => setTimeout(r, 1050));
    const third = await createBackupSnapshot({ mode: 'manual' });
    assert.ok(third.prunedCount >= 1, 'Debe depurar copias antiguas por retención');
    const files = listBackupFiles().filter((f) => f.source === 'custom');
    assert.equal(files.length, 2);

    // 3. Verificar rechazo de .zip inválido sin corromper BD actual
    const badZip = new JSZip();
    badZip.file('nota.txt', 'sin journal.db');
    const badBuffer = await badZip.generateAsync({ type: 'nodebuffer' });
    await assert.rejects(
      () => restoreFromZipBuffer(badBuffer),
      /journal\.db/
    );

    // 4. Alterar BD + media viva y verificar restauración completa + Proxy db activo
    getSqlite().prepare('DELETE FROM campaigns').run();
    fs.unlinkSync(sampleImgPath);

    const restored = await restoreFromZipBuffer(packed.buffer);
    assert.equal(restored.campaignsCount, 1);
    assert.equal(restored.sessionsCount, 1);
    assert.equal(restored.mediaFilesRestored, 1);
    assert.ok(restored.preRestoreBackupFile.startsWith('pre-restore-'));
    assert.equal(
      fs.readFileSync(sampleImgPath, 'utf-8'),
      'FAKE_PNG_BYTES'
    );

    // Verificar que el Proxy exportado `{ db }` sigue funcionando tras resetDbConnection()
    const rowsAfterRestore = await db.select().from(accounts);
    assert.equal(rowsAfterRestore.length, 1);
    assert.equal(rowsAfterRestore[0].name, 'VerifyAcc');

    closeDbConnection();
    console.log('✓ backup-service.verify.ts pasó todas las aserciones');
  } finally {
    if (prevDataDir === undefined) {
      delete process.env.DATA_DIR;
    } else {
      process.env.DATA_DIR = prevDataDir;
    }
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // Ignorar limpieza residual en Windows si aplica
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
