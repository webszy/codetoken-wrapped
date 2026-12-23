CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`clerk_user_id` text NOT NULL,
	`year` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`is_public` integer DEFAULT false NOT NULL,
	`share_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "reports_year" CHECK("reports"."year" between 2000 and 2099),
	CONSTRAINT "reports_status" CHECK("reports"."status" in ('draft', 'ready')),
	CONSTRAINT "reports_visibility" CHECK("reports"."is_public" = 0 or ("reports"."is_public" = 1 and "reports"."status" = 'ready'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reports_owner_year` ON `reports` (`clerk_user_id`,`year`);--> statement-breakpoint
CREATE UNIQUE INDEX `reports_share` ON `reports` (`share_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `reports_task_parent` ON `reports` (`id`,`clerk_user_id`,`year`);--> statement-breakpoint
CREATE TABLE `report_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`report_id` text NOT NULL,
	`clerk_user_id` text NOT NULL,
	`year` integer NOT NULL,
	`agent` text NOT NULL,
	`status` text DEFAULT 'awaiting_upload' NOT NULL,
	`token_hash` text,
	`token_version` integer DEFAULT 1 NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`report_id`,`clerk_user_id`,`year`) REFERENCES `reports`(`id`,`clerk_user_id`,`year`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "tasks_agent" CHECK("report_tasks"."agent" in ('all', 'codex', 'claude', 'antigravity', 'grok')),
	CONSTRAINT "tasks_status" CHECK("report_tasks"."status" in ('awaiting_upload', 'queued', 'processing', 'ready', 'failed', 'expired')),
	CONSTRAINT "tasks_token" CHECK(("report_tasks"."status" = 'awaiting_upload' and "report_tasks"."token_hash" is not null
    and length("report_tasks"."token_hash") = 64 and "report_tasks"."token_hash" not glob '*[^a-f0-9]*')
    or ("report_tasks"."status" <> 'awaiting_upload' and "report_tasks"."token_hash" is null)),
	CONSTRAINT "tasks_lifetime" CHECK("report_tasks"."token_version" > 0 and "report_tasks"."expires_at" > "report_tasks"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tasks_active_source` ON `report_tasks` (`clerk_user_id`,`year`,`agent`) WHERE "report_tasks"."status" in ('awaiting_upload', 'queued', 'processing');--> statement-breakpoint
CREATE INDEX `tasks_report_created` ON `report_tasks` (`report_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `tasks_expiry` ON `report_tasks` (`status`,`expires_at`);