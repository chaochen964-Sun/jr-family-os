CREATE TABLE `ops_items` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`owner_email` text NOT NULL,
	`external_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`occurred_at` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`next_step` text DEFAULT '' NOT NULL,
	`due_at` text,
	`end_at` text,
	`source_url` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `ops_sources`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_ops_items_source_external` ON `ops_items` (`source_id`,`external_id`);--> statement-breakpoint
CREATE INDEX `idx_ops_items_owner_status_date` ON `ops_items` (`owner_email`,`status`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `ops_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`provider` text NOT NULL,
	`label` text NOT NULL,
	`feed_url` text,
	`last_synced_at` text,
	`status` text DEFAULT 'needs_setup' NOT NULL,
	`detail` text,
	`enabled` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_ops_sources_owner` ON `ops_sources` (`owner_email`);