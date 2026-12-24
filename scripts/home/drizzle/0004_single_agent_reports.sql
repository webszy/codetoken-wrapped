-- Apply as one D1 migration. Abort on broken identities instead of guessing a repair.
CREATE TABLE single_agent_preflight (ok INTEGER NOT NULL CHECK (ok=1));
--> statement-breakpoint
INSERT INTO single_agent_preflight SELECT 0 WHERE
  EXISTS (SELECT 1 FROM pragma_foreign_key_check)
  OR EXISTS (SELECT 1 FROM report_tasks t LEFT JOIN report_intents i ON i.task_id=t.id WHERE i.sequence IS NULL)
  OR EXISTS (SELECT 1 FROM reports r WHERE (r.status='ready') <> (r.current_version IS NOT NULL)
    OR (r.current_version IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM report_submissions s JOIN report_tasks t ON t.id=s.task_id
      WHERE s.version=r.current_version AND t.report_id=r.id AND t.status='ready' AND s.report_json IS NOT NULL)))
  OR EXISTS (SELECT 1 FROM report_tasks t LEFT JOIN report_submissions s ON s.task_id=t.id
    WHERE (t.status='ready') <> (s.report_json IS NOT NULL))
  OR EXISTS (SELECT 1 FROM report_submissions WHERE report_json IS NOT NULL AND NOT json_valid(report_json))
  OR EXISTS (SELECT 1 FROM letter_tasks l WHERE NOT EXISTS (
    SELECT 1 FROM report_submissions s JOIN report_tasks t ON t.id=s.task_id
    WHERE s.version=l.version AND t.report_id=l.report_id AND t.status='ready'))
  OR EXISTS (SELECT 1 FROM letter_tasks l WHERE (l.status='received') <>
    EXISTS (SELECT 1 FROM report_letters p WHERE p.task_id=l.id));
--> statement-breakpoint
DROP TABLE single_agent_preflight;
--> statement-breakpoint
ALTER TABLE reports ADD agent TEXT NOT NULL DEFAULT 'legacy'
  CONSTRAINT reports_agent CHECK (agent IN ('codex','claude','antigravity','grok','legacy'));
--> statement-breakpoint
ALTER TABLE reports ADD legacy_archived INTEGER NOT NULL DEFAULT 0
  CONSTRAINT reports_archive CHECK (legacy_archived=0 OR (legacy_archived=1 AND agent='legacy'));
--> statement-breakpoint
ALTER TABLE report_submissions ADD report_id TEXT REFERENCES reports(id);
--> statement-breakpoint
ALTER TABLE report_submissions ADD report_version INTEGER CONSTRAINT submission_report_version CHECK (report_version>0);
--> statement-breakpoint
UPDATE report_submissions SET report_id=(SELECT report_id FROM report_tasks WHERE id=task_id), report_version=version;
--> statement-breakpoint
-- A reservation without a body inherits its immutable task. Every stored body must
-- corroborate the task, including selection, usage, coverage and model dimensions.
WITH source_product(source, product) AS (VALUES
    ('codex','codex'),('claude-code','claude'),('grok-cli','grok'),
    ('antigravity-cli','antigravity'),('antigravity-ide','antigravity')
  ), candidates AS (
    SELECT report_id,min(agent) AS product FROM report_tasks
    GROUP BY report_id HAVING count(DISTINCT agent)=1 AND min(agent)<>'all'
  ), bodies AS (
    SELECT report_id, report_json AS doc
    FROM report_submissions WHERE report_json IS NOT NULL
  )
UPDATE reports AS r SET agent=c.product FROM candidates c WHERE c.report_id=r.id
  AND NOT EXISTS (SELECT 1 FROM letter_tasks l WHERE l.report_id=r.id AND l.agent<>c.product)
  AND NOT EXISTS (SELECT 1 FROM bodies b WHERE b.report_id=r.id AND (
    json_extract(doc,'$.schemaVersion') IS NOT '1.0.0'
    OR json_extract(doc,'$.metadata.year') IS NOT r.year
    OR json_extract(doc,'$.selection.mode') IS NOT 'selected'
    OR EXISTS (SELECT 1 FROM json_each('["$.selection.selectedAgentIds","$.selection.discoveredAgentIds","$.selection.includedAgentIds","$.coverage.agents","$.agents"]') path
      WHERE json_type(doc,path.value) IS NOT 'array' OR json_array_length(doc,path.value)=0)
    OR EXISTS (SELECT 1 FROM json_each('["$.selection.selectedAgentIds","$.selection.discoveredAgentIds","$.selection.includedAgentIds"]') path,
      json_each(doc,path.value) evidence WHERE NOT EXISTS (
        SELECT 1 FROM source_product WHERE source=evidence.value AND product=c.product))
    OR EXISTS (SELECT 1 FROM json_each('["$.coverage.agents","$.agents","$.models","$.unattributed.models"]') path,
      json_each(doc,path.value) evidence WHERE NOT EXISTS (
        SELECT 1 FROM source_product WHERE source=CASE WHEN evidence.type='object' THEN json_extract(evidence.value,'$.agentId') END
          AND product=c.product))
    OR EXISTS (SELECT 1 FROM json_each(doc,'$.coverage.agents') a,
      json_each(CASE WHEN a.type='object' THEN a.value END,'$.sources') src
      WHERE CASE WHEN src.type='object' THEN json_extract(src.value,'$.type') END IS NULL
        OR NOT EXISTS (SELECT 1 FROM json_each(CASE json_extract(a.value,'$.agentId')
          WHEN 'codex' THEN '["codex_usage_record","codex_token_count","codex_threads"]'
          WHEN 'claude-code' THEN '["claude_messages"]'
          WHEN 'grok-cli' THEN '["grok_acp","grok_headless"]'
          WHEN 'antigravity-cli' THEN '["antigravity_cli_sqlite"]'
          WHEN 'antigravity-ide' THEN '["antigravity_ide_local"]' ELSE '[]' END) allowed
          WHERE allowed.value=json_extract(CASE WHEN src.type='object' THEN src.value END,'$.type')))
  ));
--> statement-breakpoint
UPDATE reports SET legacy_archived=1 WHERE agent='legacy';
--> statement-breakpoint
CREATE UNIQUE INDEX reports_owner_year_agent ON reports(clerk_user_id,year,agent);
--> statement-breakpoint
DROP INDEX reports_owner_year;
--> statement-breakpoint
CREATE UNIQUE INDEX tasks_active_report_agent ON report_tasks(report_id,agent)
  WHERE status IN ('awaiting_upload', 'queued', 'processing');
--> statement-breakpoint
DROP INDEX tasks_active_source;
--> statement-breakpoint
CREATE UNIQUE INDEX submissions_local_version ON report_submissions(report_id,report_version);
--> statement-breakpoint
CREATE INDEX submissions_report_version ON report_submissions(report_id,version) WHERE report_json IS NOT NULL;
--> statement-breakpoint
CREATE TRIGGER immutable_report_scope BEFORE UPDATE OF id,clerk_user_id,year,agent,legacy_archived,share_id ON reports
WHEN (NEW.id,NEW.clerk_user_id,NEW.year,NEW.agent,NEW.legacy_archived,NEW.share_id)
  IS NOT (OLD.id,OLD.clerk_user_id,OLD.year,OLD.agent,OLD.legacy_archived,OLD.share_id)
BEGIN SELECT RAISE(ABORT,'immutable report scope'); END;
--> statement-breakpoint
CREATE TRIGGER check_task_report BEFORE INSERT ON report_tasks
WHEN NOT EXISTS (SELECT 1 FROM reports WHERE id=NEW.report_id AND legacy_archived=0
  AND agent=CASE NEW.agent WHEN 'all' THEN 'legacy' ELSE NEW.agent END)
BEGIN SELECT RAISE(ABORT,'invalid report task scope'); END;
--> statement-breakpoint
CREATE TRIGGER immutable_task_scope BEFORE UPDATE OF id,report_id,agent,year,clerk_user_id ON report_tasks
WHEN (NEW.id,NEW.report_id,NEW.agent,NEW.year,NEW.clerk_user_id)
  IS NOT (OLD.id,OLD.report_id,OLD.agent,OLD.year,OLD.clerk_user_id)
BEGIN SELECT RAISE(ABORT,'immutable task scope'); END;
--> statement-breakpoint
-- Old producers omit report_id. Fill it before commit, using the original task.
CREATE TRIGGER bind_submission_report AFTER INSERT ON report_submissions
BEGIN
  UPDATE report_submissions SET report_id=(SELECT report_id FROM report_tasks WHERE id=NEW.task_id),
    report_version=(SELECT coalesce(max(report_version),0)+1 FROM report_submissions
      WHERE report_id=(SELECT report_id FROM report_tasks WHERE id=NEW.task_id))
  WHERE version=NEW.version;
END;
--> statement-breakpoint
CREATE TRIGGER check_submission_report BEFORE INSERT ON report_submissions
WHEN NEW.report_version IS NOT NULL OR NEW.report_id IS NOT NULL AND NEW.report_id IS NOT (SELECT report_id FROM report_tasks WHERE id=NEW.task_id)
BEGIN SELECT RAISE(ABORT,'invalid submission scope'); END;
--> statement-breakpoint
CREATE TRIGGER immutable_submission_scope BEFORE UPDATE OF task_id,report_id,version,report_version ON report_submissions
WHEN (OLD.report_version IS NOT NULL AND NEW.report_version IS NOT OLD.report_version) OR NEW.task_id<>OLD.task_id OR NEW.version<>OLD.version OR NEW.report_id IS NOT (SELECT report_id FROM report_tasks WHERE id=OLD.task_id)
BEGIN SELECT RAISE(ABORT,'invalid submission scope'); END;
--> statement-breakpoint
CREATE TRIGGER check_initial_report BEFORE INSERT ON reports WHEN NEW.current_version IS NOT NULL
BEGIN SELECT RAISE(ABORT,'new report cannot reference a saved version'); END;
--> statement-breakpoint
CREATE TRIGGER check_current_report BEFORE UPDATE OF current_version ON reports
WHEN NEW.current_version IS NOT NULL AND NOT EXISTS (SELECT 1 FROM report_submissions
  WHERE version=NEW.current_version AND report_id=NEW.id AND report_json IS NOT NULL)
BEGIN SELECT RAISE(ABORT,'invalid current version'); END;
--> statement-breakpoint
CREATE TRIGGER check_letter_report BEFORE INSERT ON letter_tasks
WHEN NOT EXISTS (SELECT 1 FROM reports r JOIN report_submissions s ON s.report_id=r.id
  WHERE r.id=NEW.report_id AND s.version=NEW.version AND r.legacy_archived=0
    AND (r.agent=NEW.agent OR r.agent='legacy'))
BEGIN SELECT RAISE(ABORT,'invalid letter scope'); END;
--> statement-breakpoint
CREATE TRIGGER immutable_letter_scope BEFORE UPDATE OF id,report_id,version,agent,year,clerk_user_id ON letter_tasks
WHEN (NEW.id,NEW.report_id,NEW.version,NEW.agent,NEW.year,NEW.clerk_user_id)
  IS NOT (OLD.id,OLD.report_id,OLD.version,OLD.agent,OLD.year,OLD.clerk_user_id)
BEGIN SELECT RAISE(ABORT,'immutable letter scope'); END;
