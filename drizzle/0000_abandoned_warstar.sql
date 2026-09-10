CREATE TABLE `anomalies` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`business_unit_id` text NOT NULL,
	`metric_snapshot_id` text,
	`metric_key` text NOT NULL,
	`severity` text NOT NULL,
	`title` text NOT NULL,
	`explanation` text NOT NULL,
	`baseline_value` real,
	`observed_value` real,
	`estimated_impact` real,
	`status` text DEFAULT 'open' NOT NULL,
	`detected_at` text NOT NULL,
	`resolved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`business_unit_id`) REFERENCES `business_units`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`metric_snapshot_id`) REFERENCES `metric_snapshots`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_anomalies_workspace_status` ON `anomalies` (`workspace_id`,`status`,`severity`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`actor_user_id` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`module_id` text,
	`metadata_json` text DEFAULT '{}',
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_audit_workspace_occurred` ON `audit_log` (`workspace_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_entity` ON `audit_log` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE TABLE `briefings` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`type` text NOT NULL,
	`period_start` text NOT NULL,
	`headline` text NOT NULL,
	`summary` text NOT NULL,
	`model` text,
	`prompt_version` text,
	`generated_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_briefings_workspace_type_period` ON `briefings` (`workspace_id`,`type`,`period_start`);--> statement-breakpoint
CREATE TABLE `business_units` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`timezone` text DEFAULT 'Australia/Brisbane' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_business_units_workspace_active` ON `business_units` (`workspace_id`,`active`);--> statement-breakpoint
CREATE TABLE `circles` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`color` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_circles_workspace_name` ON `circles` (`workspace_id`,`name`);--> statement-breakpoint
CREATE TABLE `contact_circles` (
	`contact_id` text NOT NULL,
	`circle_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`circle_id`) REFERENCES `circles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_contact_circles_pair` ON `contact_circles` (`contact_id`,`circle_id`);--> statement-breakpoint
CREATE TABLE `contact_labels` (
	`contact_id` text NOT NULL,
	`label_id` text NOT NULL,
	`authorized_by` text,
	`authorized_at` text,
	`expires_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`label_id`) REFERENCES `labels`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_contact_labels_pair` ON `contact_labels` (`contact_id`,`label_id`);--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`organization_id` text,
	`full_name` text NOT NULL,
	`preferred_name` text,
	`role` text,
	`email` text,
	`phone` text,
	`wechat` text,
	`suburb` text,
	`source` text,
	`relationship_stage` text DEFAULT 'new',
	`last_interaction_at` text,
	`next_step` text,
	`next_step_due_at` text,
	`connector_score` real,
	`private_notes` text,
	`consent_status` text DEFAULT 'unknown' NOT NULL,
	`archived_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_contacts_workspace_name` ON `contacts` (`workspace_id`,`full_name`);--> statement-breakpoint
CREATE INDEX `idx_contacts_next_step_due` ON `contacts` (`workspace_id`,`next_step_due_at`);--> statement-breakpoint
CREATE INDEX `idx_contacts_last_interaction` ON `contacts` (`workspace_id`,`last_interaction_at`);--> statement-breakpoint
CREATE TABLE `event_attendees` (
	`event_id` text NOT NULL,
	`contact_id` text NOT NULL,
	`status` text NOT NULL,
	`follow_up_status` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_event_attendees_pair` ON `event_attendees` (`event_id`,`contact_id`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`starts_at` text NOT NULL,
	`venue` text,
	`objective` text,
	`cost` real,
	`revenue` real,
	`lead_count` integer,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_events_workspace_starts` ON `events` (`workspace_id`,`starts_at`);--> statement-breakpoint
CREATE TABLE `files` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`object_key` text NOT NULL,
	`filename` text NOT NULL,
	`mime_type` text,
	`bytes` integer,
	`status` text DEFAULT 'ready' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_files_module_created` ON `files` (`module_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_files_object_key` ON `files` (`object_key`);--> statement-breakpoint
CREATE TABLE `interactions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`contact_id` text NOT NULL,
	`occurred_at` text NOT NULL,
	`channel` text NOT NULL,
	`direction` text,
	`summary` text NOT NULL,
	`outcome` text,
	`next_step` text,
	`file_id` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_interactions_contact_occurred` ON `interactions` (`contact_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `knowledge_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`project_id` text,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`source_title` text,
	`source_author` text,
	`source_locator` text,
	`quote_text` text,
	`transformation_status` text DEFAULT 'inbox',
	`privacy_level` text DEFAULT 'private' NOT NULL,
	`file_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_knowledge_workspace_kind` ON `knowledge_notes` (`workspace_id`,`kind`);--> statement-breakpoint
CREATE INDEX `idx_knowledge_project_kind` ON `knowledge_notes` (`project_id`,`kind`);--> statement-breakpoint
CREATE TABLE `labels` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`name` text NOT NULL,
	`color` text,
	`requires_consent` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_labels_module_name` ON `labels` (`module_id`,`name`);--> statement-breakpoint
CREATE TABLE `metric_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`business_unit_id` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`granularity` text DEFAULT 'week' NOT NULL,
	`revenue` real,
	`food_cost` real,
	`labour_cost` real,
	`platform_fees` real,
	`waste_cost` real,
	`booking_revenue` real,
	`cleaning_cost` real,
	`occupancy_rate` real,
	`average_daily_rate` real,
	`source` text DEFAULT 'manual' NOT NULL,
	`imported_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`business_unit_id`) REFERENCES `business_units`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_metrics_unit_period` ON `metric_snapshots` (`business_unit_id`,`period_start`,`granularity`);--> statement-breakpoint
CREATE TABLE `module_members` (
	`id` text PRIMARY KEY NOT NULL,
	`module_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_module_members_module_user` ON `module_members` (`module_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `modules` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`sensitivity` text DEFAULT 'private' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_modules_workspace_key` ON `modules` (`workspace_id`,`key`);--> statement-breakpoint
CREATE TABLE `note_topics` (
	`note_id` text NOT NULL,
	`topic_id` text NOT NULL,
	`relevance` real DEFAULT 1,
	`created_at` text NOT NULL,
	FOREIGN KEY (`note_id`) REFERENCES `knowledge_notes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_note_topics_pair` ON `note_topics` (`note_id`,`topic_id`);--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text,
	`suburb` text,
	`website` text,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_organizations_workspace_name` ON `organizations` (`workspace_id`,`name`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`name` text NOT NULL,
	`objective` text,
	`status` text DEFAULT 'active' NOT NULL,
	`roi_score` real,
	`owner_user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_projects_workspace_status` ON `projects` (`workspace_id`,`status`);--> statement-breakpoint
CREATE TABLE `recommendations` (
	`id` text PRIMARY KEY NOT NULL,
	`briefing_id` text NOT NULL,
	`rank` integer NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`rationale` text NOT NULL,
	`proposed_action` text NOT NULL,
	`estimated_impact` text,
	`confidence` real,
	`evidence_json` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'proposed' NOT NULL,
	`decided_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`briefing_id`) REFERENCES `briefings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_recommendations_briefing_rank` ON `recommendations` (`briefing_id`,`rank`);--> statement-breakpoint
CREATE TABLE `story_entities` (
	`id` text PRIMARY KEY NOT NULL,
	`story_project_id` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`content_json` text DEFAULT '{}' NOT NULL,
	`order_key` real,
	`status` text DEFAULT 'active' NOT NULL,
	`planted_in_entity_id` text,
	`resolved_in_entity_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`story_project_id`) REFERENCES `story_projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_story_entities_project_kind_order` ON `story_entities` (`story_project_id`,`kind`,`order_key`);--> statement-breakpoint
CREATE TABLE `story_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`working_title` text NOT NULL,
	`premise` text,
	`genre` text,
	`status` text DEFAULT 'drafting' NOT NULL,
	`target_words` integer,
	`current_words` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_story_projects_project` ON `story_projects` (`project_id`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`project_id` text,
	`title` text NOT NULL,
	`notes` text,
	`bucket` text DEFAULT 'later' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`priority` integer DEFAULT 2 NOT NULL,
	`due_at` text,
	`waiting_on_contact_id` text,
	`estimated_minutes` integer,
	`actual_minutes` integer,
	`ai_eligible` integer DEFAULT false NOT NULL,
	`roi_score` real,
	`owner_user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_tasks_workspace_bucket_status` ON `tasks` (`workspace_id`,`bucket`,`status`);--> statement-breakpoint
CREATE INDEX `idx_tasks_due_status` ON `tasks` (`due_at`,`status`);--> statement-breakpoint
CREATE INDEX `idx_tasks_project` ON `tasks` (`project_id`);--> statement-breakpoint
CREATE TABLE `topics` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`parent_topic_id` text,
	`description` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_topics_workspace_name` ON `topics` (`workspace_id`,`name`);--> statement-breakpoint
CREATE TABLE `weekly_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`week_start` text NOT NULL,
	`summary` text NOT NULL,
	`decisions_json` text DEFAULT '[]' NOT NULL,
	`evidence_json` text DEFAULT '[]' NOT NULL,
	`generated_by` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_weekly_reports_workspace_week` ON `weekly_reports` (`workspace_id`,`week_start`);--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_workspaces_owner_name` ON `workspaces` (`owner_user_id`,`name`);
--> statement-breakpoint
PRAGMA optimize;
