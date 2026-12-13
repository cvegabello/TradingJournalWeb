import { sql } from 'drizzle-orm';
import {
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const ACCOUNT_TYPES = ['PLAYBACK', 'SIM', 'PROP', 'LIVE'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ENVIRONMENTS = ['PLAYBACK', 'SIM', 'LIVE', 'BACKTEST'] as const;
export type TradingEnvironment = (typeof ENVIRONMENTS)[number];

export const DIRECTIONS = ['LONG', 'SHORT'] as const;
export type TradeDirection = (typeof DIRECTIONS)[number];

export const SOURCE_ORIGINS = ['NT8_HTTP', 'NT8_INBOX', 'CSV_IMPORT'] as const;
export type SourceOrigin = (typeof SOURCE_ORIGINS)[number];

export const INGEST_LOG_STATUSES = ['CARGADO', 'FAIL'] as const;
export type IngestLogStatus = (typeof INGEST_LOG_STATUSES)[number];

export const accounts = sqliteTable(
  'accounts',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    traderId: text('trader_id').notNull().default('default'),
    name: text('name').notNull(),
    accountType: text('account_type').$type<AccountType>().notNull().default('SIM'),
    initialBalance: real('initial_balance').notNull().default(0),
    notes: text('notes'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex('accounts_trader_name_idx').on(table.traderId, table.name),
  ]
);

export const strategies = sqliteTable(
  'strategies',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    traderId: text('trader_id').notNull().default('default'),
    codeName: text('code_name').notNull(),
    displayName: text('display_name').notNull(),
    description: text('description'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex('strategies_trader_code_idx').on(table.traderId, table.codeName),
  ]
);

export const strategyVersions = sqliteTable(
  'strategy_versions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    strategyId: integer('strategy_id')
      .notNull()
      .references(() => strategies.id, { onDelete: 'cascade' }),
    versionTag: text('version_tag').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
    defaultParamsJson: text('default_params_json'),
    changelog: text('changelog'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [
    uniqueIndex('strategy_versions_unique_idx').on(table.strategyId, table.versionTag),
  ]
);

export const sessions = sqliteTable('sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  accountId: integer('account_id')
    .notNull()
    .references(() => accounts.id, { onDelete: 'restrict' }),
  strategyVersionId: integer('strategy_version_id')
    .notNull()
    .references(() => strategyVersions.id, { onDelete: 'restrict' }),
  sessionDate: text('session_date').notNull(),
  instrument: text('instrument').notNull(),
  environment: text('environment').$type<TradingEnvironment>().notNull().default('PLAYBACK'),
  parametersJson: text('parameters_json'),
  isZeroTradeDay: integer('is_zero_trade_day', { mode: 'boolean' })
    .notNull()
    .default(false),
  runId: text('run_id'),
  isSealed: integer('is_sealed', { mode: 'boolean' }).notNull().default(false),
  sourceOrigin: text('source_origin').$type<SourceOrigin>(),
  notes: text('notes'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const campaigns = sqliteTable(
  'campaigns',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sessionId: integer('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    externalUid: text('external_uid').notNull(),
    setupName: text('setup_name').notNull(),
    direction: text('direction').$type<TradeDirection>().notNull(),
    entryTime: text('entry_time').notNull(),
    exitTime: text('exit_time').notNull(),
    totalQty: integer('total_qty').notNull(),
    grossPnl: real('gross_pnl').notNull(),
    commission: real('commission').notNull(),
    netPnl: real('net_pnl').notNull(),
    maeMax: real('mae_max').notNull().default(0),
    mfeMax: real('mfe_max').notNull().default(0),
    telemetryJson: text('telemetry_json'),
    rawLog: text('raw_log'),
    tagsJson: text('tags_json'),
    traderNotes: text('trader_notes'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(CURRENT_TIMESTAMP)`),
  },
  (table) => [uniqueIndex('campaigns_external_uid_idx').on(table.externalUid)]
);

export const tradeLegs = sqliteTable('trade_legs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  campaignId: integer('campaign_id')
    .notNull()
    .references(() => campaigns.id, { onDelete: 'cascade' }),
  externalUid: text('external_uid'),
  entryName: text('entry_name').notNull(),
  exitName: text('exit_name').notNull(),
  qty: integer('qty').notNull(),
  entryPrice: real('entry_price').notNull(),
  exitPrice: real('exit_price').notNull(),
  entryTime: text('entry_time').notNull(),
  exitTime: text('exit_time').notNull(),
  netPnl: real('net_pnl').notNull(),
  commission: real('commission').notNull(),
  bars: integer('bars').notNull().default(0),
  mae: real('mae').notNull().default(0),
  mfe: real('mfe').notNull().default(0),
});

export const attachments = sqliteTable('attachments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  campaignId: integer('campaign_id').references(() => campaigns.id, {
    onDelete: 'cascade',
  }),
  sessionId: integer('session_id').references(() => sessions.id, {
    onDelete: 'cascade',
  }),
  filePath: text('file_path').notNull(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  caption: text('caption'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const ingestLogs = sqliteTable('ingest_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  loadedAt: text('loaded_at').notNull(),
  tradeTime: text('trade_time').notNull(),
  sessionDate: text('session_date'),
  strategyVersion: text('strategy_version').notNull(),
  accountName: text('account_name').notNull(),
  origin: text('origin').$type<SourceOrigin>().notNull(),
  status: text('status').$type<IngestLogStatus>().notNull(),
  description: text('description').notNull(),
  sourceRef: text('source_ref'),
  summaryText: text('summary_text'),
});
