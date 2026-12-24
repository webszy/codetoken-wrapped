DROP INDEX `reports_deleting`;--> statement-breakpoint
ALTER TABLE `reports` ADD `delete_started` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `reports` ADD `delete_due` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `reports` ADD `delete_failures` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `reports` ADD `delete_lease` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `reports_delete_due` ON `reports` (`delete_due`,`id`) WHERE "reports"."deleting"=1;
--> statement-breakpoint
DROP TRIGGER freeze_deleting_report;
--> statement-breakpoint
-- 0005 did not store the original request time. Age is a lower bound for this backlog.
UPDATE reports SET delete_started=unixepoch() WHERE deleting=1;
--> statement-breakpoint
CREATE TRIGGER freeze_deleting_report BEFORE UPDATE OF
  id,clerk_user_id,year,status,is_public,share_id,created_at,updated_at,current_version,
  agent,legacy_archived,latest_task_id,deleting,delete_started ON reports WHEN OLD.deleting=1
BEGIN SELECT RAISE(ABORT,'report deleting'); END;
