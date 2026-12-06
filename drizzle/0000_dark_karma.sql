CREATE TABLE `accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`trader_id` text DEFAULT 'default' NOT NULL,
	`name` text NOT NULL,
	`account_type` text DEFAULT 'SIM' NOT NULL,
	`initial_balance` real DEFAULT 0 NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `accounts_trader_name_idx` ON `accounts` (`trader_id`,`name`);--> statement-breakpoint
CREATE TABLE `attachments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`campaign_id` integer,
	`session_id` integer,
	`file_path` text NOT NULL,
	`original_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`caption` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `campaigns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer NOT NULL,
	`external_uid` text NOT NULL,
	`setup_name` text NOT NULL,
	`direction` text NOT NULL,
	`entry_time` text NOT NULL,
	`exit_time` text NOT NULL,
	`total_qty` integer NOT NULL,
	`gross_pnl` real NOT NULL,
	`commission` real NOT NULL,
	`net_pnl` real NOT NULL,
	`mae_max` real DEFAULT 0 NOT NULL,
	`mfe_max` real DEFAULT 0 NOT NULL,
	`telemetry_json` text,
	`raw_log` text,
	`tags_json` text,
	`trader_notes` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `campaigns_external_uid_idx` ON `campaigns` (`external_uid`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` integer NOT NULL,
	`strategy_version_id` integer NOT NULL,
	`session_date` text NOT NULL,
	`instrument` text NOT NULL,
	`environment` text DEFAULT 'PLAYBACK' NOT NULL,
	`parameters_json` text,
	`is_zero_trade_day` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`strategy_version_id`) REFERENCES `strategy_versions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE TABLE `strategies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`trader_id` text DEFAULT 'default' NOT NULL,
	`code_name` text NOT NULL,
	`display_name` text NOT NULL,
	`description` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `strategies_trader_code_idx` ON `strategies` (`trader_id`,`code_name`);--> statement-breakpoint
CREATE TABLE `strategy_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`strategy_id` integer NOT NULL,
	`version_tag` text NOT NULL,
	`is_active` integer DEFAULT false NOT NULL,
	`default_params_json` text,
	`changelog` text,
	`created_at` text DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
	FOREIGN KEY (`strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `strategy_versions_unique_idx` ON `strategy_versions` (`strategy_id`,`version_tag`);--> statement-breakpoint
CREATE TABLE `trade_legs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`campaign_id` integer NOT NULL,
	`external_uid` text,
	`entry_name` text NOT NULL,
	`exit_name` text NOT NULL,
	`qty` integer NOT NULL,
	`entry_price` real NOT NULL,
	`exit_price` real NOT NULL,
	`entry_time` text NOT NULL,
	`exit_time` text NOT NULL,
	`net_pnl` real NOT NULL,
	`commission` real NOT NULL,
	`bars` integer DEFAULT 0 NOT NULL,
	`mae` real DEFAULT 0 NOT NULL,
	`mfe` real DEFAULT 0 NOT NULL,
	FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON UPDATE no action ON DELETE cascade
);
