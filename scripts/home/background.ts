import { resumeDeletions } from './report-deletion.ts'
import { reconcile } from './reconcile.ts'
import { consume } from './consumer.ts'

async function canRun(db: D1Database) {
  try {
    const row = await db.prepare('SELECT writes_blocked FROM home_control WHERE id=?').bind(1).first<{ writes_blocked: number }>()
    if (row?.writes_blocked === 0) return true
    if (row?.writes_blocked === 1) return false
  }
  catch { /* A failed control read must never authorize work. */ }
  console.error('background_control_unavailable')
  return false
}

export async function queued(batch: MessageBatch<string>, env: Pick<WrappedEnv, 'WRAPPED_DB'>) {
  if (!await canRun(env.WRAPPED_DB)) {
    batch.retryAll({ delaySeconds: 900 })
    return
  }
  await consume(batch, env)
}

// Keep yesterday as a small buffer for requests spanning midnight. Lifetime
// counts are independent of these short-lived daily uniqueness keys.
export async function expireViews(db: D1Database, now = Date.now()) {
  const cutoff = Math.floor(now / 86400000) - 1
  const window = 'SELECT rowid FROM report_views WHERE day<? ORDER BY day,rowid LIMIT 500'
  // Both statements see exactly the same keys. A failed batch retains them
  // for the next tick. Never re-create a retired report's distribution rows.
  const [, deleted] = await db.batch([
    db.prepare(`INSERT INTO distribution_daily(target,day,channel,views)
      SELECT target,day,channel,count(*) FROM report_views
      WHERE rowid IN (${window}) AND channel IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM reports WHERE share_id=target AND deleting=1)
      GROUP BY target,day,channel
      ON CONFLICT(target,day,channel) DO UPDATE SET views=views+excluded.views`).bind(cutoff),
    db.prepare(`DELETE FROM report_views WHERE rowid IN (${window})`).bind(cutoff),
  ])
  return deleted
}

export async function scheduled(_event: ScheduledController, env: Pick<WrappedEnv, 'WRAPPED_DB'>) {
  if (!await canRun(env.WRAPPED_DB)) return
  const [recovery, deletions] = await Promise.all([reconcile(env.WRAPPED_DB), resumeDeletions(env.WRAPPED_DB).catch((error) => {
    const reason = error instanceof Error && error.message === 'DELETE_CURSOR_UNAVAILABLE' ? 'cursor' : 'database'
    console.error('report_cleanup_failed', { reason })
    throw new Error('REPORT_CLEANUP_FAILED')
  })])
  await expireViews(env.WRAPPED_DB).catch(() => console.error('view_cleanup_failed'))
  console.info('task_reconciliation', recovery)
  console.info('report_cleanup', deletions)
}
