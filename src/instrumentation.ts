const globalForStartup = globalThis as unknown as {
  __journalStartupInboxDone?: boolean;
};

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureBackupSchedulerStarted } = await import(
      '@/lib/backup-scheduler'
    );
    ensureBackupSchedulerStarted();

    if (!globalForStartup.__journalStartupInboxDone) {
      globalForStartup.__journalStartupInboxDone = true;
      try {
        const { syncInboxOnStartup } = await import('@/lib/telemetry-ingest');
        syncInboxOnStartup();
      } catch (err) {
        console.error(
          '[StartupInbox] Error procesando inbox/ al arranque:',
          err
        );
      }
    }
  }
}
