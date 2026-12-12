CREATE TABLE `ops_deleted_items` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`source_id` text NOT NULL,
	`external_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_ops_deleted_source_external` ON `ops_deleted_items` (`source_id`,`external_id`);