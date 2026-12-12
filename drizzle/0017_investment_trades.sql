CREATE TABLE `investment_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`name` text NOT NULL,
	`broker` text DEFAULT '' NOT NULL,
	`currency` text NOT NULL,
	`created_at` text NOT NULL,
	`archived_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_investment_accounts_owner_name` ON `investment_accounts` (`owner_email`,`name`);--> statement-breakpoint
CREATE TABLE `investment_trade_files` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`trade_id` text NOT NULL,
	`object_key` text NOT NULL,
	`filename` text NOT NULL,
	`bytes` integer NOT NULL,
	`sha256` text NOT NULL,
	`created_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`trade_id`) REFERENCES `investment_trades`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_investment_trade_files_object_key` ON `investment_trade_files` (`object_key`);--> statement-breakpoint
CREATE INDEX `idx_investment_trade_files_trade` ON `investment_trade_files` (`trade_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `investment_trades` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`account_id` text NOT NULL,
	`trade_date` text NOT NULL,
	`side` text NOT NULL,
	`asset_type` text NOT NULL,
	`symbol` text NOT NULL,
	`quantity_micro` integer NOT NULL,
	`price_micro` integer NOT NULL,
	`amount_cents` integer NOT NULL,
	`fee_cents` integer NOT NULL,
	`currency` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`payload_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`account_id`) REFERENCES `investment_accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_investment_trades_owner_account_date` ON `investment_trades` (`owner_email`,`account_id`,`trade_date`);