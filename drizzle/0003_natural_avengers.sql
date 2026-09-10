CREATE TABLE `calendar_items` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`connection_id` text,
	`external_id` text,
	`title` text NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text,
	`all_day` integer DEFAULT false NOT NULL,
	`category` text NOT NULL,
	`location` text,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`linked_entity_type` text,
	`linked_entity_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`connection_id`) REFERENCES `source_connections`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_calendar_items_workspace_start` ON `calendar_items` (`workspace_id`,`starts_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_calendar_items_connection_external` ON `calendar_items` (`connection_id`,`external_id`);--> statement-breakpoint
CREATE TABLE `family_members` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`display_name` text NOT NULL,
	`relationship` text NOT NULL,
	`date_of_birth` text,
	`linked_user_id` text,
	`guardian_member_id` text,
	`consent_status` text DEFAULT 'pending' NOT NULL,
	`consent_granted_at` text,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_family_members_workspace_active` ON `family_members` (`workspace_id`,`archived_at`);--> statement-breakpoint
CREATE TABLE `growth_measurements` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`measured_at` text NOT NULL,
	`weight_kg` real,
	`length_height_cm` real,
	`head_circumference_cm` real,
	`percentile_json` text DEFAULT '{}' NOT NULL,
	`source` text DEFAULT 'clinician' NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `health_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_growth_measurements_profile_date` ON `growth_measurements` (`profile_id`,`measured_at`);--> statement-breakpoint
CREATE TABLE `health_care_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`provider` text,
	`due_at` text,
	`completed_at` text,
	`status` text DEFAULT 'planned' NOT NULL,
	`result_summary` text,
	`file_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `health_profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_health_actions_profile_status_due` ON `health_care_actions` (`profile_id`,`status`,`due_at`);--> statement-breakpoint
CREATE TABLE `health_daily_checkins` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`local_date` text NOT NULL,
	`energy_score` integer,
	`craving_score` integer,
	`sleep_hours` real,
	`sugary_drink_count` integer DEFAULT 0 NOT NULL,
	`regular_meal_count` integer DEFAULT 0 NOT NULL,
	`after_meal_walk_minutes` integer DEFAULT 0 NOT NULL,
	`strength_minutes` integer DEFAULT 0 NOT NULL,
	`trigger_notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `health_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_health_checkins_profile_date` ON `health_daily_checkins` (`profile_id`,`local_date`);--> statement-breakpoint
CREATE TABLE `health_immunisations` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`vaccine_name` text NOT NULL,
	`dose_label` text,
	`administered_at` text,
	`due_at` text,
	`provider` text,
	`status` text DEFAULT 'due' NOT NULL,
	`evidence_file_id` text,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `health_profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`evidence_file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_health_immunisations_profile_status_due` ON `health_immunisations` (`profile_id`,`status`,`due_at`);--> statement-breakpoint
CREATE TABLE `health_measurements` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`measured_at` text NOT NULL,
	`kind` text NOT NULL,
	`value` real NOT NULL,
	`unit` text NOT NULL,
	`source` text NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `health_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_health_measurements_profile_kind_date` ON `health_measurements` (`profile_id`,`kind`,`measured_at`);--> statement-breakpoint
CREATE TABLE `health_medications` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text NOT NULL,
	`name` text NOT NULL,
	`instructions` text,
	`prescriber` text,
	`started_at` text,
	`ended_at` text,
	`active` integer DEFAULT true NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `health_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_health_medications_profile_active` ON `health_medications` (`profile_id`,`active`);--> statement-breakpoint
CREATE TABLE `health_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`family_member_id` text NOT NULL,
	`height_cm` real,
	`breastfeeding` integer,
	`gestational_diabetes_history` integer DEFAULT false NOT NULL,
	`postpartum_ogtt_status` text DEFAULT 'unknown' NOT NULL,
	`activity_notes` text,
	`medications_json` text DEFAULT '[]' NOT NULL,
	`consent_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`family_member_id`) REFERENCES `family_members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_health_profiles_workspace_member` ON `health_profiles` (`workspace_id`,`family_member_id`);--> statement-breakpoint
CREATE TABLE `message_action_items` (
	`id` text PRIMARY KEY NOT NULL,
	`thread_id` text NOT NULL,
	`source_record_id` text,
	`task_id` text,
	`title` text NOT NULL,
	`proposed_due_at` text,
	`confidence` real,
	`review_status` text DEFAULT 'proposed' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`thread_id`) REFERENCES `message_threads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_record_id`) REFERENCES `source_records`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_message_actions_thread_review` ON `message_action_items` (`thread_id`,`review_status`);--> statement-breakpoint
CREATE TABLE `message_threads` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`external_id` text NOT NULL,
	`display_name` text,
	`participant_json` text DEFAULT '[]' NOT NULL,
	`last_message_at` text,
	`summary` text,
	`privacy_level` text DEFAULT 'restricted' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`connection_id`) REFERENCES `source_connections`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_message_threads_connection_external` ON `message_threads` (`connection_id`,`external_id`);--> statement-breakpoint
CREATE INDEX `idx_message_threads_workspace_last` ON `message_threads` (`workspace_id`,`last_message_at`);--> statement-breakpoint
CREATE TABLE `reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`business_unit_id` text NOT NULL,
	`provider` text NOT NULL,
	`external_id` text NOT NULL,
	`guest_display_name` text,
	`check_in_at` text NOT NULL,
	`check_out_at` text NOT NULL,
	`status` text NOT NULL,
	`guest_count` integer,
	`gross_amount` real,
	`payout_amount` real,
	`currency` text DEFAULT 'AUD',
	`cleaning_status` text,
	`source_updated_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`business_unit_id`) REFERENCES `business_units`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_reservations_provider_external` ON `reservations` (`provider`,`external_id`);--> statement-breakpoint
CREATE INDEX `idx_reservations_unit_checkin` ON `reservations` (`business_unit_id`,`check_in_at`);