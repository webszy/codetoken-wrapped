CREATE TABLE `home_control` (
	`id` integer PRIMARY KEY NOT NULL,
	`generation` integer DEFAULT 0 NOT NULL,
	`due` integer DEFAULT 0 NOT NULL,
	`report_id` text DEFAULT '' NOT NULL,
	`writes_blocked` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "control_singleton" CHECK("home_control"."id"=1),
	CONSTRAINT "control_generation" CHECK(typeof("home_control"."generation")='integer' and "home_control"."generation" between 0 and 9007199254740991),
	CONSTRAINT "control_due" CHECK(typeof("home_control"."due")='integer' and "home_control"."due" between 0 and 9007199254740991),
	CONSTRAINT "control_blocked" CHECK("home_control"."writes_blocked" in (0,1))
);
--> statement-breakpoint
INSERT INTO home_control(id) VALUES(1);
--> statement-breakpoint
-- The write fence must work even when an older binary owns the D1 binding.
-- A missing control row also denies mutations. Operator-only state changes
-- require separate access control outside the Worker.
CREATE TRIGGER protect_home_control BEFORE DELETE ON home_control
BEGIN SELECT RAISE(ABORT,'control required'); END;
--> statement-breakpoint
CREATE TRIGGER protect_home_control_insert BEFORE INSERT ON home_control
BEGIN SELECT RAISE(ABORT,'control exists'); END;
--> statement-breakpoint
CREATE TRIGGER pause_deletion_cursor BEFORE UPDATE OF generation,due,report_id ON home_control
WHEN OLD.writes_blocked=1
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_reports_insert BEFORE INSERT ON reports
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_reports_update BEFORE UPDATE ON reports
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_reports_delete BEFORE DELETE ON reports
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_tasks_insert BEFORE INSERT ON report_tasks
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_tasks_update BEFORE UPDATE ON report_tasks
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_tasks_delete BEFORE DELETE ON report_tasks
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_intents_insert BEFORE INSERT ON report_intents
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_intents_update BEFORE UPDATE ON report_intents
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_intents_delete BEFORE DELETE ON report_intents
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_submissions_insert BEFORE INSERT ON report_submissions
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_submissions_update BEFORE UPDATE ON report_submissions
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_submissions_delete BEFORE DELETE ON report_submissions
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_letter_tasks_insert BEFORE INSERT ON letter_tasks
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_letter_tasks_update BEFORE UPDATE ON letter_tasks
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_letter_tasks_delete BEFORE DELETE ON letter_tasks
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_letters_insert BEFORE INSERT ON report_letters
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_letters_update BEFORE UPDATE ON report_letters
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_report_letters_delete BEFORE DELETE ON report_letters
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_retired_report_ids_insert BEFORE INSERT ON retired_report_ids
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_retired_report_ids_update BEFORE UPDATE ON retired_report_ids
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_retired_report_ids_delete BEFORE DELETE ON retired_report_ids
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
