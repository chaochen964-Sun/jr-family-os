CREATE TABLE `action_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`title` text NOT NULL,
	`source` text DEFAULT '自己' NOT NULL,
	`why` text DEFAULT '' NOT NULL,
	`value` text DEFAULT '' NOT NULL,
	`path` text DEFAULT '' NOT NULL,
	`cost` text DEFAULT '' NOT NULL,
	`test` text DEFAULT '' NOT NULL,
	`go_criteria` text DEFAULT '' NOT NULL,
	`stop_criteria` text DEFAULT '' NOT NULL,
	`next_action` text DEFAULT '' NOT NULL,
	`feedback_date` text,
	`status` text DEFAULT 'Clarify' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_action_cards_owner_status` ON `action_cards` (`owner_email`,`status`);--> statement-breakpoint
CREATE INDEX `idx_action_cards_feedback` ON `action_cards` (`owner_email`,`feedback_date`);--> statement-breakpoint
CREATE TABLE `behavior_experiments` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`trigger` text NOT NULL,
	`old_pattern` text DEFAULT '' NOT NULL,
	`new_pattern` text DEFAULT '' NOT NULL,
	`experiment` text DEFAULT '' NOT NULL,
	`result` text DEFAULT '' NOT NULL,
	`learning` text DEFAULT '' NOT NULL,
	`system_update` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'Test' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_behavior_experiments_owner_status` ON `behavior_experiments` (`owner_email`,`status`);--> statement-breakpoint
CREATE TABLE `life_project_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`name` text NOT NULL,
	`monthly_value` text DEFAULT '' NOT NULL,
	`capital_used` text DEFAULT '' NOT NULL,
	`ruby_hours` text DEFAULT '' NOT NULL,
	`jack_hours` text DEFAULT '' NOT NULL,
	`stress` integer,
	`certainty` integer,
	`growth` integer,
	`ruby_willingness` integer,
	`biggest_issue` text DEFAULT '' NOT NULL,
	`decision` text DEFAULT '验证' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_life_project_reviews_owner_name` ON `life_project_reviews` (`owner_email`,`name`);--> statement-breakpoint
CREATE TABLE `household_snapshots` (
	`owner_email` text PRIMARY KEY NOT NULL,
	`cash_offset` text DEFAULT '' NOT NULL,
	`investments` text DEFAULT '' NOT NULL,
	`property_value_debt` text DEFAULT '' NOT NULL,
	`monthly_fixed_cost` text DEFAULT '' NOT NULL,
	`business_capital` text DEFAULT '' NOT NULL,
	`ruby_income` text DEFAULT '' NOT NULL,
	`jack_income` text DEFAULT '' NOT NULL,
	`goals` text DEFAULT '' NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `weekly_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_email` text NOT NULL,
	`week_start` text NOT NULL,
	`completed` text DEFAULT '' NOT NULL,
	`outcomes` text DEFAULT '' NOT NULL,
	`delays` text DEFAULT '' NOT NULL,
	`new_pits` text DEFAULT '' NOT NULL,
	`drop_candidates` text DEFAULT '' NOT NULL,
	`next_three` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_weekly_reviews_owner_week` ON `weekly_reviews` (`owner_email`,`week_start`);
