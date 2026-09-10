CREATE TABLE `finance_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`revision_id` text NOT NULL,
	`item_key` text NOT NULL,
	`category` text NOT NULL,
	`name` text NOT NULL,
	`amount_cents` integer,
	`mortgage_cents` integer,
	`position` integer NOT NULL,
	FOREIGN KEY (`revision_id`) REFERENCES `finance_revisions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_finance_entry_revision_key` ON `finance_entries` (`revision_id`,`item_key`);--> statement-breakpoint
CREATE TABLE `finance_months` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`month` text NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`revision_id` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_finance_month_owner` ON `finance_months` (`owner_email`,`month`);--> statement-breakpoint
CREATE TABLE `finance_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`month_id` text NOT NULL,
	`version` integer NOT NULL,
	`snapshot_date` text NOT NULL,
	`reviewed` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`payload_hash` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`month_id`) REFERENCES `finance_months`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_finance_revision_version` ON `finance_revisions` (`month_id`,`version`);