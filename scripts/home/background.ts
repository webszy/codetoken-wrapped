import { retireViews } from './view-retention.ts'
import { resumeAccountDeletions } from './account-deletion.ts'
import { clerkAccount, type ClerkBindings } from './clerk-account.ts'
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
  const [, deleted] = await db.batch(retireViews(db, window, cutoff))
  return deleted
}

export async function scheduled(_event: ScheduledController, env: Pick<WrappedEnv, 'WRAPPED_DB'> & ClerkBindings) {
  if (!await canRun(env.WRAPPED_DB)) return
  const accounts = await resumeAccountDeletions(env.WRAPPED_DB, clerkAccount(env).remove)
    .catch(() => console.error('account_recovery_failed'))
  if (accounts?.attempted) console.info('account_cleanup', accounts)
  const [recovery, deletions] = await Promise.all([reconcile(env.WRAPPED_DB), resumeDeletions(env.WRAPPED_DB).catch((error) => {
    const reason = error instanceof Error && error.message === 'DELETE_CURSOR_UNAVAILABLE' ? 'cursor' : 'database'
    console.error('report_cleanup_failed', { reason })
    throw new Error('REPORT_CLEANUP_FAILED')
  })])
  await expireViews(env.WRAPPED_DB).catch(() => console.error('view_cleanup_failed'))
  console.info('task_reconciliation', recovery)
  console.info('report_cleanup', deletions)
}
