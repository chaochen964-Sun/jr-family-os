CREATE TABLE `finance_budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`ledger_id` text NOT NULL,
	`category_id` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`planned_amount` real NOT NULL,
	`actual_amount` real,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`ledger_id`) REFERENCES `finance_ledgers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `transaction_categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_finance_budgets_ledger_category_period` ON `finance_budgets` (`ledger_id`,`category_id`,`period_start`);--> statement-breakpoint
CREATE TABLE `finance_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`ledger_id` text,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`target_amount` real,
	`current_amount` real,
	`target_date` text,
	`priority` integer DEFAULT 2 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`assumptions_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ledger_id`) REFERENCES `finance_ledgers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_finance_goals_workspace_status_priority` ON `finance_goals` (`workspace_id`,`status`,`priority`);--> statement-breakpoint
CREATE TABLE `finance_ledgers` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`business_unit_id` text,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`currency` text DEFAULT 'AUD' NOT NULL,
	`status` text DEFAULT 'setup' NOT NULL,
	`owner_user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`business_unit_id`) REFERENCES `business_units`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_finance_ledgers_workspace_type` ON `finance_ledgers` (`workspace_id`,`type`);--> statement-breakpoint
CREATE INDEX `idx_finance_ledgers_business_unit` ON `finance_ledgers` (`business_unit_id`);--> statement-breakpoint
CREATE TABLE `finance_periods` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`closed_at` text,
	`closed_by` text,
	`summary_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_finance_periods_workspace_start` ON `finance_periods` (`workspace_id`,`period_start`);--> statement-breakpoint
CREATE TABLE `financial_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`ledger_id` text NOT NULL,
	`name` text NOT NULL,
	`institution` text,
	`last_four` text,
	`type` text NOT NULL,
	`currency` text DEFAULT 'AUD' NOT NULL,
	`opening_balance` real,
	`current_balance` real,
	`balance_as_of` text,
	`source_connection_id` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`ledger_id`) REFERENCES `finance_ledgers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_connection_id`) REFERENCES `source_connections`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_financial_accounts_ledger_active` ON `financial_accounts` (`ledger_id`,`active`);--> statement-breakpoint
CREATE TABLE `financial_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`ledger_id` text NOT NULL,
	`account_id` text NOT NULL,
	`category_id` text,
	`occurred_at` text NOT NULL,
	`posted_at` text,
	`amount` real NOT NULL,
	`currency` text DEFAULT 'AUD' NOT NULL,
	`direction` text NOT NULL,
	`merchant` text,
	`description` text,
	`source` text NOT NULL,
	`external_id` text,
	`gst_amount` real,
	`receipt_file_id` text,
	`reconciliation_status` text DEFAULT 'unreviewed' NOT NULL,
	`private_notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ledger_id`) REFERENCES `finance_ledgers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `financial_accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `transaction_categories`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`receipt_file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_financial_transactions_ledger_date` ON `financial_transactions` (`ledger_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_financial_transactions_account_review` ON `financial_transactions` (`account_id`,`reconciliation_status`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_financial_transactions_account_external` ON `financial_transactions` (`account_id`,`external_id`);--> statement-breakpoint
CREATE TABLE `net_worth_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`snapshot_date` text NOT NULL,
	`liquid_assets` real,
	`investments` real,
	`property_assets` real,
	`business_assets` real,
	`total_liabilities` real,
	`net_worth` real,
	`evidence_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_net_worth_workspace_date` ON `net_worth_snapshots` (`workspace_id`,`snapshot_date`);--> statement-breakpoint
CREATE TABLE `transaction_categories` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`ledger_type` text NOT NULL,
	`parent_id` text,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`tax_treatment` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_transaction_categories_workspace_scope_name` ON `transaction_categories` (`workspace_id`,`ledger_type`,`name`);