// All statements in one batch see the same, immutable set of tasks until the
// final child DELETE. Each task has at most one submission and four letter slots.
const taskPage = `SELECT t.id FROM reports r JOIN report_tasks t ON t.report_id=r.id
  WHERE r.id=? AND r.deleting=1 ORDER BY t.created_at,t.rowid LIMIT 16`
const versions = `SELECT version FROM report_submissions WHERE task_id IN (${taskPage})`

async function deletePage(db: D1Database, id: string) {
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

const backoff = 'delete_due=?+min(21600,600 << min(delete_failures,6)),delete_failures=delete_failures+1'

// Reserve before touching children. A crash, even before a failed page can
// record its error, rotates this report behind other due work. D1 serializes
// page transactions, so even a worker outliving its lease cannot double-retire.
export async function cleanDeletedReport(db: D1Database, id: string, now = Math.floor(Date.now() / 1000), scheduled = false) {
  return cleanPage(db, id, now, scheduled)
}

function counters() {
  return { attempts: 0, claimed: 0, completed: 0, skipped: 0, claimFailures: 0, pageFailures: 0, scheduleFailures: 0 }
}

async function cleanPage(db: D1Database, id: string, now: number, scheduled: boolean, stats = counters()) {
  stats.attempts++
  const lease = now + 120
  let claimed
  try {
    claimed = await db.prepare(`UPDATE reports SET delete_lease=?,delete_due=?
      WHERE id=? AND deleting=1 AND delete_lease<=? AND (?=0 OR delete_due<=?) RETURNING id`)
      .bind(lease, lease, id, now, Number(scheduled), now).first()
  }
  catch (error) {
    stats.claimFailures++
    // Do not touch lease fields here. The claim may have committed before the
    // response failed, or a competing cleaner may have won in the meantime.
    try {
      await db.prepare(`UPDATE reports SET ${backoff}
        WHERE id=? AND deleting=1 AND delete_lease<=? AND delete_due<=?`).bind(now, id, now, now).run()
    }
    catch { stats.scheduleFailures++ }
    throw error
  }
  if (!claimed) {
    stats.skipped++
    if (scheduled) return 'deleting' as const
    const exists = await db.prepare('SELECT id FROM reports WHERE id=?').bind(id).first()
    return exists ? 'deleting' as const : 'deleted' as const
  }
  stats.claimed++
  let status
  try { status = await deletePage(db, id) }
  catch (error) {
    stats.pageFailures++
    try {
      await db.prepare(`UPDATE reports SET ${backoff},delete_lease=0
        WHERE id=? AND deleting=1 AND delete_lease=?`).bind(now, id, lease).run()
    }
    catch { stats.scheduleFailures++ }
    throw error
  }
  if (status === 'deleted') stats.completed++
  else {
    try {
      await db.prepare(`UPDATE reports SET delete_due=?,delete_lease=0,delete_failures=0
        WHERE id=? AND deleting=1 AND delete_lease=?`).bind(now + 1, id, lease).run()
    }
    catch (error) {
      stats.scheduleFailures++
      throw error
    }
  }
  return status
}

export async function deleteReport(db: D1Database, owner: string, id: string) {
  const started = await db.prepare(`UPDATE reports SET deleting=1,current_version=NULL,is_public=0,status='draft',
      delete_started=unixepoch(),delete_due=unixepoch()
    WHERE id=? AND clerk_user_id=? AND year=2026 AND deleting=0 RETURNING id`).bind(id, owner).first()
  if (!started && !await db.prepare(`SELECT id FROM reports WHERE id=? AND clerk_user_id=?
    AND year=2026 AND deleting=1`).bind(id, owner).first()) return null
  return { reportId: id, status: await cleanDeletedReport(db, id) }
}

const pageBudget = 5
const candidateLimit = 10

type Candidate = { id: string, due: number }
type Cursor = Candidate & { generation: number }

// A removed report is still a valid seek key. Only the exceptional path
// touches the singleton, and only after actually trying the first window.
async function rescueWindow(
  db: D1Database, now: number, head: Candidate,
  attempt: (rows: Candidate[]) => Promise<Candidate | undefined>,
) {
  const read = () => db.prepare(`SELECT generation,due,report_id AS id FROM home_control
    WHERE id=1 AND writes_blocked=0`).bind().first<Cursor>()
  const cursor = await read()
  if (!cursor) throw new Error('DELETE_CURSOR_UNAVAILABLE')
  const start = cursor.due > head.due || (cursor.due === head.due && cursor.id > head.id) ? cursor : head
  const { results } = await db.prepare(`SELECT id,delete_due AS due FROM reports INDEXED BY reports_delete_due
    WHERE deleting=1 AND (delete_due,id)>(?,?) AND delete_due<=?
    ORDER BY delete_due,id LIMIT ?`).bind(start.due, start.id, now, candidateLimit).all<Candidate>()
  const last = await attempt(results)
  // Never advance over unattempted rows when the page budget runs out.
  const next = results.length < candidateLimit && last === results.at(-1) ? undefined : last
  // A concurrent winner may already have wrapped. Compare generations even
  // when the seek keys are identical, so a late runner cannot undo progress.
  const updated = await db.prepare(`UPDATE home_control SET generation=generation+1,due=?,report_id=?
    WHERE id=1 AND generation=? AND writes_blocked=0 RETURNING generation`)
    .bind(next?.due ?? 0, next?.id ?? '', cursor.generation).first()
  if (!updated && ((await read())?.generation ?? -1) <= cursor.generation) throw new Error('DELETE_CURSOR_UNAVAILABLE')
}

export async function resumeDeletions(db: D1Database, now = Math.floor(Date.now() / 1000)) {
  const stats = counters()
  const seen = new Set<string>()
  let failures = 0
  async function attempt(rows: Candidate[]) {
    let last: Candidate | undefined
    for (const row of rows) {
      if (stats.claimed >= pageBudget) break
      if (seen.has(row.id)) continue
      seen.add(row.id)
      last = row
      try { await cleanPage(db, row.id, now, true, stats) }
      catch { failures++ }
    }
    return last
  }
  const { results } = await db.prepare(`SELECT id,delete_due AS due FROM reports WHERE deleting=1 AND delete_due<=?
    ORDER BY delete_due,id LIMIT ?`).bind(now, candidateLimit).all<Candidate>()
  await attempt(results)

  if (stats.claimed < pageBudget && stats.scheduleFailures && stats.claimFailures && results.length === candidateLimit) {
    try { await rescueWindow(db, now, results[candidateLimit - 1]!, attempt) }
    catch { throw new Error('DELETE_CURSOR_UNAVAILABLE') }
  }
  const backlog = await db.prepare(`SELECT count(*) AS pending,
    max(0,?-coalesce(min(nullif(delete_started,0)),?)) AS oldestSeconds,
    coalesce(sum(delete_failures),0) AS consecutiveFailures FROM reports WHERE deleting=1`)
    .bind(now, now).first<{ pending: number, oldestSeconds: number, consecutiveFailures: number }>()
  return { ...backlog, failures, ...stats }
}
