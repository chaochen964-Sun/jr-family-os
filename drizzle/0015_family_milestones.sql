CREATE TABLE `family_milestones` (
	`owner_email` text NOT NULL,
	`id` text NOT NULL,
	`version` integer NOT NULL,
	`content_json` text NOT NULL,
	`mutation_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	PRIMARY KEY(`owner_email`, `id`)
);
