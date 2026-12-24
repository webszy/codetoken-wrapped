import { recoverySeconds } from './recovery.ts'

// Each scan reads only the oldest unreviewed active rows via a partial index.
// Set a hint tied to this message, never infer delivery failure from elapsed time.
// The subqueries and the update run in one SQLite statement per task kind.
export async function reconcile(db: D1Database, now = Date.now()) {
  const cutoff = Math.floor(now / 1000) - recoverySeconds
  const result = await db.batch([
    db.prepare(`UPDATE report_tasks SET recovery_message_id=(
      SELECT message_id FROM report_submissions WHERE task_id=report_tasks.id)
      WHERE id IN (SELECT id FROM report_tasks INDEXED BY tasks_reconcile
        WHERE status in ('queued','processing') AND recovery_message_id IS NULL AND updated_at<=?
        AND EXISTS (SELECT 1 FROM reports WHERE id=report_tasks.report_id AND deleting=0)
        ORDER BY updated_at LIMIT 20)
      AND EXISTS (SELECT 1 FROM report_submissions WHERE task_id=report_tasks.id AND report_json IS NULL)
      RETURNING 1 AS reviewed`).bind(cutoff),
    db.prepare(`UPDATE letter_tasks SET recovery_message_id=message_id
      WHERE id IN (SELECT id FROM letter_tasks INDEXED BY letters_reconcile
        WHERE status in ('queued','processing') AND recovery_message_id IS NULL AND updated_at<=?
        AND EXISTS (SELECT 1 FROM reports WHERE id=letter_tasks.report_id AND deleting=0)
        ORDER BY updated_at LIMIT 20)
      AND message_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM report_letters l
        WHERE l.report_id=letter_tasks.report_id AND l.version=letter_tasks.version AND l.agent=letter_tasks.agent)
      RETURNING 1 AS reviewed`).bind(cutoff),
  ])
  return { reports: result[0]!.results.length, letters: result[1]!.results.length }
}
