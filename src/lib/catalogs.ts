import { asc, desc, eq, sql } from 'drizzle-orm';

import { db } from '@/db';
import {
  accounts,
  sessions,
  strategies,
  strategyVersions,
  type AccountType,
} from '@/db/schema';

export interface AccountWithCount {
  id: number;
  traderId: string;
  name: string;
  accountType: AccountType;
  initialBalance: number;
  notes: string | null;
  createdAt: string;
  sessionCount: number;
}

export interface StrategyVersionWithCount {
  id: number;
  strategyId: number;
  versionTag: string;
  isActive: boolean;
  defaultParamsJson: string | null;
  changelog: string | null;
  createdAt: string;
  sessionCount: number;
}

export interface StrategyWithVersions {
  id: number;
  traderId: string;
  codeName: string;
  displayName: string;
  description: string | null;
  createdAt: string;
  versions: StrategyVersionWithCount[];
  sessionCount: number;
}

export function listAccountsWithCounts(): AccountWithCount[] {
  return db
    .select({
      id: accounts.id,
      traderId: accounts.traderId,
      name: accounts.name,
      accountType: accounts.accountType,
      initialBalance: accounts.initialBalance,
      notes: accounts.notes,
      createdAt: accounts.createdAt,
      sessionCount: sql<number>`count(${sessions.id})`,
    })
    .from(accounts)
    .leftJoin(sessions, eq(sessions.accountId, accounts.id))
    .where(eq(accounts.traderId, 'default'))
    .groupBy(accounts.id)
    .orderBy(asc(accounts.name))
    .all();
}

export function listStrategiesWithVersions(): StrategyWithVersions[] {
  const strategyRows = db
    .select()
    .from(strategies)
    .where(eq(strategies.traderId, 'default'))
    .orderBy(asc(strategies.codeName))
    .all();

  const versionRows = db
    .select({
      id: strategyVersions.id,
      strategyId: strategyVersions.strategyId,
      versionTag: strategyVersions.versionTag,
      isActive: strategyVersions.isActive,
      defaultParamsJson: strategyVersions.defaultParamsJson,
      changelog: strategyVersions.changelog,
      createdAt: strategyVersions.createdAt,
      sessionCount: sql<number>`count(${sessions.id})`,
    })
    .from(strategyVersions)
    .leftJoin(sessions, eq(sessions.strategyVersionId, strategyVersions.id))
    .groupBy(strategyVersions.id)
    .orderBy(desc(strategyVersions.isActive), desc(strategyVersions.id))
    .all();

  const versionsByStrategy = new Map<number, StrategyVersionWithCount[]>();
  for (const v of versionRows) {
    const list = versionsByStrategy.get(v.strategyId) ?? [];
    list.push(v);
    versionsByStrategy.set(v.strategyId, list);
  }

  return strategyRows.map((s) => {
    const versions = versionsByStrategy.get(s.id) ?? [];
    const totalSessions = versions.reduce(
      (acc, v) => acc + Number(v.sessionCount ?? 0),
      0
    );
    return {
      ...s,
      versions,
      sessionCount: totalSessions,
    };
  });
}
