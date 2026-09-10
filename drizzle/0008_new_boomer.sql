CREATE TABLE `tax_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`revision_id` text NOT NULL,
	`item_key` text NOT NULL,
	`category` text NOT NULL,
	`name` text NOT NULL,
	`amount_cents` integer,
	`position` integer NOT NULL,
	FOREIGN KEY (`revision_id`) REFERENCES `tax_revisions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_tax_entry_revision_key` ON `tax_entries` (`revision_id`,`item_key`);--> statement-breakpoint
CREATE TABLE `tax_records` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`year` text NOT NULL,
	`person` text NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`revision_id` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_tax_record_owner_year_person` ON `tax_records` (`owner_email`,`year`,`person`);--> statement-breakpoint
CREATE TABLE `tax_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`record_id` text NOT NULL,
	`version` integer NOT NULL,
	`residency` text NOT NULL,
	`medicare` text NOT NULL,
	`gross_cents` integer,
	`salary_cents` integer,
	`rfba_cents` integer,
	`withheld_cents` integer,
	`reviewed` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`payload_hash` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`record_id`) REFERENCES `tax_records`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_tax_revision_version` ON `tax_revisions` (`record_id`,`version`);