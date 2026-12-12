export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureBackupSchedulerStarted } = await import(
      '@/lib/backup-scheduler'
    );
    ensureBackupSchedulerStarted();
  }
}
