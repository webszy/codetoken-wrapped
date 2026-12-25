CREATE TABLE `report_engagement` (
	`target` text PRIMARY KEY NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`likes` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "engagement_counts" CHECK("report_engagement"."views">=0 AND "report_engagement"."likes">=0)
);
--> statement-breakpoint
CREATE TABLE `report_likes` (
	`target` text NOT NULL,
	`visitor` text NOT NULL,
	PRIMARY KEY(`target`, `visitor`),
	FOREIGN KEY (`target`) REFERENCES `report_engagement`(`target`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `report_views` (
	`target` text NOT NULL,
	`visitor` text NOT NULL,
	`day` integer NOT NULL,
	PRIMARY KEY(`target`, `visitor`, `day`),
	FOREIGN KEY (`target`) REFERENCES `report_engagement`(`target`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `view_expiry` ON `report_views` (`day`);
--> statement-breakpoint
-- Only an inserted relation can add to the totals. Removing expired view
-- keys intentionally has no inverse trigger.
CREATE TRIGGER count_report_view AFTER INSERT ON report_views
BEGIN
  INSERT INTO report_engagement(target,views) VALUES (NEW.target,1)
  ON CONFLICT(target) DO UPDATE SET views=views+1;
END;
--> statement-breakpoint
CREATE TRIGGER count_report_like AFTER INSERT ON report_likes
BEGIN
  INSERT INTO report_engagement(target,likes) VALUES (NEW.target,1)
  ON CONFLICT(target) DO UPDATE SET likes=likes+1;
END;
--> statement-breakpoint
CREATE TRIGGER remove_report_like AFTER DELETE ON report_likes
BEGIN
  UPDATE report_engagement SET likes=likes-1 WHERE target=OLD.target;
END;
--> statement-breakpoint
CREATE TRIGGER retire_engagement AFTER DELETE ON reports
BEGIN
  DELETE FROM report_engagement WHERE target=OLD.share_id;
END;
--> statement-breakpoint
CREATE TRIGGER fence_report_engagement_insert BEFORE INSERT ON report_engagement
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_engagement_update BEFORE UPDATE ON report_engagement
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_engagement_delete BEFORE DELETE ON report_engagement
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_views_insert BEFORE INSERT ON report_views
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_views_update BEFORE UPDATE ON report_views
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_views_delete BEFORE DELETE ON report_views
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_likes_insert BEFORE INSERT ON report_likes
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_likes_update BEFORE UPDATE ON report_likes
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_likes_delete BEFORE DELETE ON report_likes
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
