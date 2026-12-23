CREATE TABLE `report_submissions` (
	`version` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` text NOT NULL,
	`message_id` text NOT NULL,
	`digest` text NOT NULL,
	`receipt_hash` text NOT NULL,
	`submitted_at` integer NOT NULL,
	`dispatch_until` integer NOT NULL,
	`report_json` text,
	FOREIGN KEY (`task_id`) REFERENCES `report_tasks`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "submission_hashes" CHECK(length("report_submissions"."digest") = 64 and length("report_submissions"."receipt_hash") = 64),
	CONSTRAINT "submission_bytes" CHECK("report_submissions"."report_json" is null or length(cast("report_submissions"."report_json" as blob)) <= 110000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `report_submissions_task_id_unique` ON `report_submissions` (`task_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `report_submissions_message_id_unique` ON `report_submissions` (`message_id`);--> statement-breakpoint
ALTER TABLE `reports` ADD `current_version` integer;