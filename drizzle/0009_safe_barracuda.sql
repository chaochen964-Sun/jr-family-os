CREATE TABLE `family_health_appointments` (
	`id` text PRIMARY KEY NOT NULL,
	`revision_id` text NOT NULL,
	`item_key` text NOT NULL,
	`title` text NOT NULL,
	`starts_at` text,
	`ends_at` text,
	`status` text NOT NULL,
	`practitioner` text NOT NULL,
	`location` text NOT NULL,
	`private_note` text NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`revision_id`) REFERENCES `family_health_revisions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_family_health_appointment_revision` ON `family_health_appointments` (`revision_id`,`item_key`);--> statement-breakpoint
CREATE TABLE `family_health_measurements` (
	`id` text PRIMARY KEY NOT NULL,
	`revision_id` text NOT NULL,
	`item_key` text NOT NULL,
	`date` text NOT NULL,
	`height_mm` integer,
	`weight_grams` integer,
	`position` integer NOT NULL,
	FOREIGN KEY (`revision_id`) REFERENCES `family_health_revisions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_family_health_measurement_revision` ON `family_health_measurements` (`revision_id`,`item_key`);--> statement-breakpoint
CREATE TABLE `family_health_records` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`member` text NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`revision_id` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_family_health_owner_member` ON `family_health_records` (`owner_email`,`member`);--> statement-breakpoint
CREATE TABLE `family_health_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`record_id` text NOT NULL,
	`version` integer NOT NULL,
	`display_name` text NOT NULL,
	`birthday` text,
	`consent` text NOT NULL,
	`medical_history` text NOT NULL,
	`payload_hash` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`record_id`) REFERENCES `family_health_records`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_family_health_record_version` ON `family_health_revisions` (`record_id`,`version`);