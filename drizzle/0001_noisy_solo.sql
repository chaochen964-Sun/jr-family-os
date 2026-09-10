CREATE TABLE `project_participants` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`contact_id` text,
	`organization_id` text,
	`role` text NOT NULL,
	`confirmation_status` text DEFAULT 'unconfirmed' NOT NULL,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_project_participants_project` ON `project_participants` (`project_id`,`confirmation_status`);--> statement-breakpoint
CREATE TABLE `source_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`provider` text NOT NULL,
	`account_label` text,
	`status` text DEFAULT 'needs_setup' NOT NULL,
	`scope_json` text DEFAULT '{}' NOT NULL,
	`last_synced_at` text,
	`error_message` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_source_connections_workspace_provider_module` ON `source_connections` (`workspace_id`,`provider`,`module_id`);--> statement-breakpoint
CREATE TABLE `source_records` (
	`id` text PRIMARY KEY NOT NULL,
	`connection_id` text NOT NULL,
	`project_id` text,
	`external_id` text NOT NULL,
	`record_type` text NOT NULL,
	`title` text,
	`occurred_at` text,
	`summary` text,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`privacy_level` text DEFAULT 'restricted' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `source_connections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_source_records_connection_external` ON `source_records` (`connection_id`,`external_id`);--> statement-breakpoint
CREATE INDEX `idx_source_records_project_occurred` ON `source_records` (`project_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `task_dependencies` (
	`task_id` text NOT NULL,
	`depends_on_task_id` text NOT NULL,
	`kind` text DEFAULT 'finish_to_start' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`depends_on_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_task_dependencies_pair` ON `task_dependencies` (`task_id`,`depends_on_task_id`);