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

export async function scheduled(_event: ScheduledController, env: Pick<WrappedEnv, 'WRAPPED_DB'>) {
  if (!await canRun(env.WRAPPED_DB)) return
  const [recovery, deletions] = await Promise.all([reconcile(env.WRAPPED_DB), resumeDeletions(env.WRAPPED_DB).catch((error) => {
    const reason = error instanceof Error && error.message === 'DELETE_CURSOR_UNAVAILABLE' ? 'cursor' : 'database'
    console.error('report_cleanup_failed', { reason })
    throw new Error('REPORT_CLEANUP_FAILED')
  })])
  console.info('task_reconciliation', recovery)
  console.info('report_cleanup', deletions)
}
