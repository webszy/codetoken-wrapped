CREATE TABLE `retired_report_ids` (
	`report_id` text PRIMARY KEY NOT NULL,
	`share_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `retired_report_ids_share_id_unique` ON `retired_report_ids` (`share_id`);--> statement-breakpoint
ALTER TABLE `reports` ADD `latest_task_id` text;--> statement-breakpoint
ALTER TABLE `reports` ADD `deleting` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `reports_deleting` ON `reports` (`id`) WHERE "reports"."deleting"=1;--> statement-breakpoint
CREATE INDEX `letter_tasks_version` ON `letter_tasks` (`version`);--> statement-breakpoint
CREATE INDEX `report_letters_version` ON `report_letters` (`version`);
--> statement-breakpoint
UPDATE reports SET latest_task_id=(
  SELECT t.id FROM report_tasks t JOIN report_intents i ON i.task_id=t.id
  WHERE t.report_id=reports.id ORDER BY i.sequence DESC LIMIT 1
);
--> statement-breakpoint
CREATE TRIGGER latest_report_attempt AFTER INSERT ON report_tasks
BEGIN UPDATE reports SET latest_task_id=NEW.id WHERE id=NEW.report_id; END;
--> statement-breakpoint
CREATE TRIGGER retire_report_ids AFTER DELETE ON reports
BEGIN INSERT INTO retired_report_ids(report_id,share_id) VALUES(OLD.id,OLD.share_id); END;
--> statement-breakpoint
CREATE TRIGGER reject_retired_report BEFORE INSERT ON reports
WHEN EXISTS (SELECT 1 FROM retired_report_ids WHERE report_id=NEW.id OR share_id=NEW.share_id)
BEGIN SELECT RAISE(ABORT,'retired report identifier'); END;
--> statement-breakpoint
CREATE TRIGGER freeze_deleting_report BEFORE UPDATE ON reports WHEN OLD.deleting=1
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
--> statement-breakpoint
CREATE TRIGGER freeze_report_tasks_insert BEFORE INSERT ON report_tasks
WHEN EXISTS (SELECT 1 FROM reports WHERE id=NEW.report_id AND deleting=1)
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
--> statement-breakpoint
CREATE TRIGGER freeze_report_tasks_update BEFORE UPDATE ON report_tasks
WHEN EXISTS (SELECT 1 FROM reports WHERE id=NEW.report_id AND deleting=1)
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
--> statement-breakpoint
CREATE TRIGGER freeze_letter_tasks_insert BEFORE INSERT ON letter_tasks
WHEN EXISTS (SELECT 1 FROM reports WHERE id=NEW.report_id AND deleting=1)
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
--> statement-breakpoint
CREATE TRIGGER freeze_letter_tasks_update BEFORE UPDATE ON letter_tasks
WHEN EXISTS (SELECT 1 FROM reports WHERE id=NEW.report_id AND deleting=1)
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
--> statement-breakpoint
CREATE TRIGGER freeze_report_submissions_insert BEFORE INSERT ON report_submissions
WHEN EXISTS (SELECT 1 FROM reports WHERE id=(SELECT report_id FROM report_tasks WHERE id=NEW.task_id) AND deleting=1)
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
--> statement-breakpoint
CREATE TRIGGER freeze_report_submissions_update BEFORE UPDATE ON report_submissions
WHEN EXISTS (SELECT 1 FROM reports WHERE id=(SELECT report_id FROM report_tasks WHERE id=NEW.task_id) AND deleting=1)
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
--> statement-breakpoint
CREATE TRIGGER freeze_report_letters_insert BEFORE INSERT ON report_letters
WHEN EXISTS (SELECT 1 FROM reports WHERE id=NEW.report_id AND deleting=1)
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
