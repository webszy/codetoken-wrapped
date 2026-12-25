CREATE TABLE `analytics_coverage` (
	`id` integer PRIMARY KEY NOT NULL,
	`started_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `deleted_daily` (
	`day` integer PRIMARY KEY NOT NULL,
	`deleted` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `distribution_daily` (
	`target` text NOT NULL,
	`day` integer NOT NULL,
	`channel` text NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`added` integer DEFAULT 0 NOT NULL,
	`removed` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`target`, `day`, `channel`),
	FOREIGN KEY (`target`) REFERENCES `report_engagement`(`target`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `distribution_days` ON `distribution_daily` (`day`);--> statement-breakpoint
CREATE TABLE `report_referrals` (
	`task_id` text PRIMARY KEY NOT NULL,
	`target` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `report_tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target`) REFERENCES `report_engagement`(`target`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `referrals_target` ON `report_referrals` (`target`);--> statement-breakpoint
ALTER TABLE `report_engagement` ADD `share_changed_at` integer;--> statement-breakpoint
CREATE INDEX `sharing_changes` ON `report_engagement` (`share_changed_at`) WHERE "report_engagement"."share_changed_at" is not null;--> statement-breakpoint
CREATE INDEX `reports_public` ON `reports` (`is_public`,`deleting`);--> statement-breakpoint
ALTER TABLE `report_views` ADD `channel` text;--> statement-breakpoint
ALTER TABLE `report_views` ADD `recorded_at` integer;--> statement-breakpoint
CREATE INDEX `submissions_received` ON `report_submissions` (`submitted_at`,`task_id`);--> statement-breakpoint
CREATE INDEX `tasks_created` ON `report_tasks` (`created_at`);--> statement-breakpoint
CREATE INDEX `tasks_outcome` ON `report_tasks` (`status`,`updated_at`,`report_id`);
--> statement-breakpoint
INSERT INTO analytics_coverage(id,started_at) VALUES(1,unixepoch());
--> statement-breakpoint
-- Only state transitions count. Cascades during retirement are not unlikes.
CREATE TRIGGER daily_like AFTER INSERT ON report_likes
BEGIN
  INSERT INTO distribution_daily(target,day,channel,added)
  VALUES(NEW.target,unixepoch()/86400,'',1)
  ON CONFLICT(target,day,channel) DO UPDATE SET added=added+1;
END;
--> statement-breakpoint
CREATE TRIGGER daily_unlike AFTER DELETE ON report_likes
WHEN EXISTS (SELECT 1 FROM report_engagement WHERE target=OLD.target)
BEGIN
  INSERT INTO distribution_daily(target,day,channel,removed)
  VALUES(OLD.target,unixepoch()/86400,'',1)
  ON CONFLICT(target,day,channel) DO UPDATE SET removed=removed+1;
END;
--> statement-breakpoint
CREATE TRIGGER share_transition AFTER UPDATE OF is_public ON reports
WHEN NEW.is_public<>OLD.is_public AND NEW.deleting=0
BEGIN
  INSERT INTO report_engagement(target,share_changed_at) VALUES(NEW.share_id,unixepoch())
  ON CONFLICT(target) DO UPDATE SET share_changed_at=excluded.share_changed_at;
END;
--> statement-breakpoint
CREATE TRIGGER deletion_started AFTER UPDATE OF deleting ON reports
WHEN OLD.deleting=0 AND NEW.deleting=1
BEGIN
  INSERT INTO deleted_daily(day,deleted) VALUES(unixepoch()/86400,1)
  ON CONFLICT(day) DO UPDATE SET deleted=deleted+1;
  DELETE FROM report_referrals WHERE target=NEW.share_id;
  DELETE FROM report_referrals WHERE task_id IN (SELECT id FROM report_tasks WHERE report_id=NEW.id);
  DELETE FROM distribution_daily WHERE target=NEW.share_id;
END;
--> statement-breakpoint
CREATE TRIGGER fence_referrals BEFORE INSERT ON report_referrals
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
