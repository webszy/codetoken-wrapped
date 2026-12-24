// All statements in one batch see the same, immutable set of tasks until the
// final child DELETE. Each task has at most one submission and four letter slots.
const taskPage = `SELECT t.id FROM reports r JOIN report_tasks t ON t.report_id=r.id
  WHERE r.id=? AND r.deleting=1 ORDER BY t.created_at,t.rowid LIMIT 16`
const versions = `SELECT version FROM report_submissions WHERE task_id IN (${taskPage})`

export async function cleanDeletedReport(db: D1Database, id: string) {
  const statements = [
    `DELETE FROM report_letters WHERE version IN (${versions})`,
    `DELETE FROM letter_tasks WHERE version IN (${versions})`,
    `DELETE FROM report_submissions WHERE task_id IN (${taskPage})`,
    `DELETE FROM report_intents WHERE task_id IN (${taskPage})`,
    `DELETE FROM report_tasks WHERE id IN (${taskPage})`,
    `DELETE FROM reports WHERE id=? AND deleting=1
      AND NOT EXISTS (SELECT 1 FROM report_tasks WHERE report_id=reports.id)`,
    'SELECT deleting FROM reports WHERE id=?',
  ]
  const result = await db.batch(statements.map(query => db.prepare(query).bind(id)))
  return result.at(-1)!.results.length ? 'deleting' as const : 'deleted' as const
}

export async function deleteReport(db: D1Database, owner: string, id: string) {
  // The flag commits before cleanup. A failed request remains inaccessible
  // and can be resumed by ID, or by the existing scheduled Worker.
  const started = await db.prepare(`UPDATE reports SET deleting=1,current_version=NULL,is_public=0,status='draft'
    WHERE id=? AND clerk_user_id=? AND year=2026 AND deleting=0 RETURNING id`).bind(id, owner).first()
  if (!started && !await db.prepare(`SELECT id FROM reports WHERE id=? AND clerk_user_id=?
    AND year=2026 AND deleting=1`).bind(id, owner).first()) return null
  return { reportId: id, status: await cleanDeletedReport(db, id) }
}

export async function resumeDeletions(db: D1Database) {
  const { results } = await db.prepare('SELECT id FROM reports WHERE deleting=1 ORDER BY id LIMIT 5').bind().all<{ id: string }>()
  // Continue the other selected reports on a recoverable failure.
  let failed = false
  for (const row of results) {
    try { await cleanDeletedReport(db, row.id) }
    catch { failed = true }
  }
  if (failed) throw new Error('REPORT_CLEANUP_PENDING')
}
