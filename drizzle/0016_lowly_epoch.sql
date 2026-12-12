CREATE TABLE `ai_report_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`kind` text NOT NULL,
	`scope_key` text NOT NULL,
	`source_hash` text NOT NULL,
	`source_version` integer NOT NULL,
	`model` text NOT NULL,
	`status` text NOT NULL,
	`charge_micros` integer NOT NULL,
	`budget_month` text NOT NULL,
	`budget_day` text NOT NULL,
	`output_hash` text,
	`saved_text` text,
	`saved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_ai_runs_owner_month` ON `ai_report_runs` (`owner_email`,`budget_month`);--> statement-breakpoint
CREATE INDEX `idx_ai_runs_owner_scope` ON `ai_report_runs` (`owner_email`,`kind`,`scope_key`,`saved_at`);