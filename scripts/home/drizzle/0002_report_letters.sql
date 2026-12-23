CREATE TABLE `letter_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`report_id` text NOT NULL,
	`year` integer NOT NULL,
	`version` integer NOT NULL,
	`agent` text NOT NULL,
	`clerk_user_id` text NOT NULL,
	`status` text DEFAULT 'awaiting_letter' NOT NULL,
	`token_hash` text NOT NULL,
	`token_version` integer DEFAULT 1 NOT NULL,
	`expires_at` integer NOT NULL,
	`message_id` text,
	`digest` text,
	`submitted_at` integer,
	`dispatch_until` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`version`) REFERENCES `report_submissions`(`version`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`report_id`,`clerk_user_id`,`year`) REFERENCES `reports`(`id`,`clerk_user_id`,`year`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "letter_product" CHECK("letter_tasks"."agent" in ('codex','claude','antigravity','grok')),
	CONSTRAINT "letter_state" CHECK("letter_tasks"."status" in ('awaiting_letter','queued','processing','received','failed')),
	CONSTRAINT "letter_credential" CHECK(length("letter_tasks"."token_hash")=64 and "letter_tasks"."token_version">0 and "letter_tasks"."expires_at">"letter_tasks"."created_at"),
	CONSTRAINT "letter_dispatch" CHECK(("letter_tasks"."status"='awaiting_letter' and "letter_tasks"."message_id" is null and "letter_tasks"."digest" is null
    and "letter_tasks"."submitted_at" is null and "letter_tasks"."dispatch_until" is null) or
    ("letter_tasks"."message_id" is not null and "letter_tasks"."digest" is not null and length("letter_tasks"."digest")=64
    and "letter_tasks"."submitted_at" is not null and "letter_tasks"."dispatch_until" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `letter_tasks_message_id_unique` ON `letter_tasks` (`message_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `letter_task_slot` ON `letter_tasks` (`report_id`,`version`,`agent`);--> statement-breakpoint
CREATE UNIQUE INDEX `letter_task_parent` ON `letter_tasks` (`id`,`report_id`,`year`,`version`,`agent`);--> statement-breakpoint
CREATE TABLE `report_letters` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`report_id` text NOT NULL,
	`year` integer NOT NULL,
	`version` integer NOT NULL,
	`agent` text NOT NULL,
	`retrospective` text NOT NULL,
	`outlook` text NOT NULL,
	`language` text NOT NULL,
	`status` text DEFAULT 'received' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`version`) REFERENCES `report_submissions`(`version`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`,`report_id`,`year`,`version`,`agent`) REFERENCES `letter_tasks`(`id`,`report_id`,`year`,`version`,`agent`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "letter_received" CHECK("report_letters"."status"='received'),
	CONSTRAINT "letter_size" CHECK(length("report_letters"."retrospective") between 1 and 200 and length("report_letters"."outlook") between 1 and 200
    and length("report_letters"."language") between 2 and 35)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `letter_slot` ON `report_letters` (`report_id`,`version`,`agent`);