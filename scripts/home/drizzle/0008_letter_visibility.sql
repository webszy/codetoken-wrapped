ALTER TABLE `report_letters` ADD `is_public` integer DEFAULT false NOT NULL;
--> statement-breakpoint
-- Approval belongs to the exact received text and slot.
CREATE TRIGGER reset_letter_visibility AFTER UPDATE OF
  id,task_id,report_id,year,version,agent,language,retrospective,outlook ON report_letters
WHEN NEW.is_public=1
BEGIN UPDATE report_letters SET is_public=0 WHERE id=NEW.id; END;
--> statement-breakpoint
-- Stopping and later re-enabling a link must not republish any letters.
CREATE TRIGGER unshare_current_letters AFTER UPDATE OF is_public ON reports
WHEN OLD.is_public=1 AND NEW.is_public=0
BEGIN
  UPDATE report_letters SET is_public=0
  WHERE report_id=OLD.id AND version=OLD.current_version AND is_public=1;
END;
