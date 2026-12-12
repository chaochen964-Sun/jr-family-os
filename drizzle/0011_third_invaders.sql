CREATE TABLE `calendar_icon_days` (
	`owner_email` text NOT NULL,
	`day` text NOT NULL,
	`icon_key` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`owner_email`, `day`, `icon_key`)
);
--> statement-breakpoint
CREATE TABLE `calendar_icon_meanings` (
	`owner_email` text NOT NULL,
	`icon_key` text NOT NULL,
	`label` text NOT NULL,
	`version` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`owner_email`, `icon_key`)
);
