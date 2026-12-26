CREATE TABLE `account_deletions` (
	`owner_hash` text PRIMARY KEY NOT NULL,
	`clerk_user_id` text,
	`cursor` text DEFAULT '' NOT NULL,
	`due` integer DEFAULT 0 NOT NULL,
	`lease` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "deletion_owner_hash" CHECK(length("account_deletions"."owner_hash")=64 AND "account_deletions"."owner_hash" NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "deletion_due" CHECK(typeof("account_deletions"."due")='integer' AND "account_deletions"."due">=0),
	CONSTRAINT "deletion_lease" CHECK(typeof("account_deletions"."lease")='integer' AND "account_deletions"."lease">=0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_deletions_clerk_user_id_unique` ON `account_deletions` (`clerk_user_id`);--> statement-breakpoint
CREATE INDEX `account_deletions_due` ON `account_deletions` (`due`,`owner_hash`);
--> statement-breakpoint
-- 0004 already makes report ownership immutable. This also blocks the insert
-- path, including requests that passed authentication just before deletion.
CREATE TRIGGER freeze_account_reports BEFORE INSERT ON reports
WHEN EXISTS (SELECT 1 FROM account_deletions WHERE clerk_user_id=NEW.clerk_user_id)
BEGIN SELECT RAISE(ABORT,'account deleting'); END;
--> statement-breakpoint
CREATE TRIGGER fence_account_deletions_insert BEFORE INSERT ON account_deletions
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_account_deletions_update BEFORE UPDATE ON account_deletions
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
--> statement-breakpoint
CREATE TRIGGER fence_account_deletions_delete BEFORE DELETE ON account_deletions
WHEN (SELECT writes_blocked FROM home_control WHERE id=1) IS NOT 0
BEGIN SELECT RAISE(ABORT,'writes blocked'); END;
