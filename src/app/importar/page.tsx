import { desc, eq } from 'drizzle-orm';

import { Nt8Importer } from '@/components/importar/Nt8Importer';
import { db } from '@/db';
import { accounts, sessions, strategies, strategyVersions } from '@/db/schema';
import {
  listAccountsWithCounts,
  listStrategiesWithVersions,
} from '@/lib/catalogs';
import { computeSessionCoverageAudit } from '@/lib/analytics';
import { listLoadedSessions } from '@/lib/sessions-service';

export const dynamic = 'force-dynamic';

export default function ImportarPage() {
  const accountsList = listAccountsWithCounts();
  const strategiesList = listStrategiesWithVersions();
  const loadedSessions = listLoadedSessions();
  const auditIncompleteDates = computeSessionCoverageAudit();
  const zeroSessions = db
    .select({
      id: sessions.id,
      sessionDate: sessions.sessionDate,
      instrument: sessions.instrument,
      environment: sessions.environment,
      notes: sessions.notes,
      accountName: accounts.name,
      strategyCode: strategies.codeName,
      versionTag: strategyVersions.versionTag,
    })
    .from(sessions)
    .innerJoin(accounts, eq(sessions.accountId, accounts.id))
    .innerJoin(
      strategyVersions,
      eq(sessions.strategyVersionId, strategyVersions.id)
    )
    .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
    .where(eq(sessions.isZeroTradeDay, true))
    .orderBy(desc(sessions.sessionDate), desc(sessions.id))
    .limit(50)
    .all();

  return (
    <Nt8Importer
      accounts={accountsList}
      strategies={strategiesList}
      initialZeroTradeSessions={zeroSessions}
      initialLoadedSessions={loadedSessions}
      initialAuditIncompleteDates={auditIncompleteDates}
    />
  );
}
