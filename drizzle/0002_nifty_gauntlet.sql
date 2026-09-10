CREATE TABLE `academy_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`week_id` text,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`brief` text,
	`target_words_min` integer,
	`target_words_max` integer,
	`due_at` text,
	`status` text DEFAULT 'planned' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`week_id`) REFERENCES `academy_weeks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_academy_assignments_course_status` ON `academy_assignments` (`course_id`,`status`);--> statement-breakpoint
CREATE TABLE `academy_courses` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`code` text NOT NULL,
	`title` text NOT NULL,
	`year_number` integer,
	`phase` text,
	`order_key` real,
	`status` text DEFAULT 'planned' NOT NULL,
	`progress_percent` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `learning_programs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_academy_courses_program_code` ON `academy_courses` (`program_id`,`code`);--> statement-breakpoint
CREATE INDEX `idx_academy_courses_program_status` ON `academy_courses` (`program_id`,`status`);--> statement-breakpoint
CREATE TABLE `academy_readings` (
	`id` text PRIMARY KEY NOT NULL,
	`program_id` text NOT NULL,
	`course_id` text,
	`week_id` text,
	`title` text NOT NULL,
	`author` text,
	`locator` text,
	`status` text DEFAULT 'planned' NOT NULL,
	`started_at` text,
	`completed_at` text,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`program_id`) REFERENCES `learning_programs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`week_id`) REFERENCES `academy_weeks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_academy_readings_program_status` ON `academy_readings` (`program_id`,`status`);--> statement-breakpoint
CREATE TABLE `academy_submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`assignment_id` text NOT NULL,
	`file_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`submitted_at` text,
	`feedback` text,
	`grade` text,
	`revision_notes` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`assignment_id`) REFERENCES `academy_assignments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_academy_submissions_assignment_version` ON `academy_submissions` (`assignment_id`,`version`);--> statement-breakpoint
CREATE TABLE `academy_weeks` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`week_number` integer NOT NULL,
	`title` text,
	`lecture_status` text DEFAULT 'not_started',
	`tutorial_status` text DEFAULT 'not_started',
	`revision_status` text DEFAULT 'not_started',
	`status` text DEFAULT 'planned' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `academy_courses`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_academy_weeks_course_week` ON `academy_weeks` (`course_id`,`week_number`);--> statement-breakpoint
CREATE TABLE `learning_programs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`module_id` text NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`duration_years_min` integer,
	`duration_years_max` integer,
	`target` text,
	`handbook_file_id` text,
	`handbook_version` text,
	`tutorial_room_url` text,
	`current_year` integer DEFAULT 1 NOT NULL,
	`current_phase` text,
	`current_week` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`module_id`) REFERENCES `modules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`handbook_file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_learning_programs_project` ON `learning_programs` (`project_id`);