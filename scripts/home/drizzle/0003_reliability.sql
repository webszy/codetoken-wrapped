CREATE TABLE `report_intents` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`task_id` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `report_tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `report_intents_task_id_unique` ON `report_intents` (`task_id`);--> statement-breakpoint
ALTER TABLE `letter_tasks` ADD `recovery_message_id` text;--> statement-breakpoint
CREATE INDEX `letters_reconcile` ON `letter_tasks` (`updated_at`) WHERE "letter_tasks"."status" in ('queued','processing') and "letter_tasks"."recovery_message_id" is null;--> statement-breakpoint
ALTER TABLE `report_submissions` ADD `receipt_version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `report_tasks` ADD `recovery_message_id` text;--> statement-breakpoint
CREATE INDEX `tasks_reconcile` ON `report_tasks` (`updated_at`) WHERE "report_tasks"."status" in ('queued','processing') and "report_tasks"."recovery_message_id" is null;
--> statement-breakpoint
-- Preserve every existing version and pointer. Only legacy tasks need a tie-breaker.
INSERT INTO report_intents(task_id) SELECT id FROM report_tasks ORDER BY created_at, rowid;
--> statement-breakpoint
-- Also records tasks inserted by the previous producer during rollout.
CREATE TRIGGER assign_report_intent AFTER INSERT ON report_tasks
BEGIN
  INSERT INTO report_intents(task_id) VALUES (NEW.id);
END;
--> statement-breakpoint
-- Outstanding legacy reservations have a verifiable current task credential.
-- Never promote an unverifiable historic receipt to a newer generation.
UPDATE report_submissions SET
  receipt_hash=(SELECT token_hash FROM report_tasks WHERE id=report_submissions.task_id),
  receipt_version=(SELECT token_version FROM report_tasks WHERE id=report_submissions.task_id)
WHERE task_id IN (SELECT id FROM report_tasks WHERE status='awaiting_upload' AND token_version>1);
--> statement-breakpoint
CREATE TRIGGER rotate_report_receipt AFTER UPDATE OF token_version ON report_tasks
WHEN NEW.status='awaiting_upload' AND NEW.token_version>OLD.token_version
BEGIN
  UPDATE report_submissions SET receipt_hash=NEW.token_hash, receipt_version=NEW.token_version
    WHERE task_id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER legacy_report_receipt AFTER INSERT ON report_submissions
WHEN NEW.receipt_version=1 AND (SELECT token_version FROM report_tasks WHERE id=NEW.task_id)>1
BEGIN
  UPDATE report_submissions SET receipt_version=(SELECT token_version FROM report_tasks WHERE id=NEW.task_id)
    WHERE task_id=NEW.task_id AND receipt_hash=(SELECT token_hash FROM report_tasks WHERE id=NEW.task_id);
END;
