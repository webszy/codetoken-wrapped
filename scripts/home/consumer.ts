import { z } from 'zod'
import { combinedId, saveBundledLetter } from './letters/bundled.ts'
import { parseLetter } from './letters/content.ts'
import { processLetter, failLetter } from './letters/consumer.ts'
import { deadQueue } from './recovery.ts'
import { utf8Bytes } from '../../shared/wrapped/size.ts'
import { matchesReceipt, markQueued, messageByteLimit, normalize } from './submission.ts'
import type { Receipt, Task } from './submission.ts'

const receiptFields = {
  taskId: z.uuidv4(), messageId: z.uuidv4(), digest: z.string().regex(/^[a-f0-9]{64}$/),
  submittedAt: z.int().positive(),
}
const envelope = z.union([
  // Stage 06.3 deliveries may still be in flight without a discriminator.
  z.strictObject({ ...receiptFields, type: z.literal('report_submission').optional(), report: z.unknown() }),
  z.strictObject({ ...receiptFields, messageId: z.string().regex(/^[0-9a-f]{64}$/),
    type: z.literal('report_submission'), report: z.unknown(), letter: z.unknown() }),
  z.strictObject({ ...receiptFields, type: z.literal('letter_submission'), letter: z.unknown() }),
])

type Saved = Pick<Task, 'agent' | 'year' | 'status'> & { version: number, reportId: string, deleting: number }

async function processOne(db: D1Database, msg: Receipt & { report: unknown }) {
  const { taskId, messageId, digest, submittedAt } = msg
  const saved = await db.prepare(`SELECT r.deleting, t.status, t.year, t.agent, t.report_id AS reportId, s.version
    FROM report_tasks t JOIN reports r ON r.id=t.report_id
      AND (r.agent=t.agent OR r.agent='legacy' AND (r.legacy_archived=1 OR t.agent='all'))
    JOIN report_submissions s ON s.task_id=t.id AND s.report_id=t.report_id
    WHERE t.id=? AND s.message_id=? AND s.digest=? AND s.submitted_at=?`)
    .bind(taskId, messageId, digest, submittedAt).first<Saved>()
  if (!saved) {
    const live = await db.prepare('SELECT id FROM report_tasks WHERE id=?').bind(taskId).first()
    if (!live) return
    throw new Error('UNKNOWN_MESSAGE')
  }
  if (saved.deleting) return
  const letter = 'letter' in msg ? parseLetter(msg.letter) : null
  if (messageId.length === 64 && (!letter || letter.agent !== saved.agent || await combinedId(taskId, letter) !== messageId)) {
    throw new Error('INVALID_BUNDLED_LETTER')
  }
  // A committed historical receipt can be acknowledged without reevaluating its old scope.
  if (saved.status === 'ready' || saved.status === 'expired') {
    if (!await matchesReceipt(msg.report, digest)) throw new Error('INVALID_MESSAGE')
    return
  }
  const result = await normalize(msg.report, saved)
  if (result.error === 'NO_USABLE_DATA' && result.digest === digest) {
    // A pre-upgrade diagnostic may already be in flight. Preserve the current report.
    await markFailed(db, msg)
    return
  }
  if (result.error || result.digest !== digest) throw new Error('INVALID_MESSAGE')
  if (saved.status === 'failed') throw new Error('CLOSED_TASK')

  // Receiving the message proves admission even if the producer lost its response.
  const processing = db.prepare(`UPDATE report_tasks SET status='processing', recovery_message_id=NULL, updated_at=unixepoch()
    WHERE id=? AND status='queued' AND EXISTS (
      SELECT 1 FROM report_submissions WHERE task_id=report_tasks.id AND message_id=?)`).bind(taskId, messageId)
  if (saved.status === 'awaiting_upload') await db.batch([markQueued(db, msg), processing])
  else if (saved.status === 'queued') await processing.run()

  // D1 executes this batch in one transaction. Duplicate deliveries cannot rewrite
  // the payload. An older version may finish without changing the current pointer.
  const { version, reportId } = saved
  const results = await db.batch<{ status: string }>([
    db.prepare(`UPDATE report_submissions SET report_json=? WHERE version=? AND message_id=? AND report_json IS NULL
      AND EXISTS (SELECT 1 FROM report_tasks WHERE id=? AND status='processing')`)
      .bind(result.json, version, messageId, taskId),
    db.prepare(`UPDATE reports SET current_version=?, status='ready', updated_at=unixepoch()
      WHERE id=? AND EXISTS (
        SELECT 1 FROM report_intents incoming
        JOIN report_submissions s ON s.task_id=incoming.task_id
        WHERE s.report_id=reports.id AND incoming.task_id=? AND s.version=? AND s.report_json IS NOT NULL
        AND (reports.current_version IS NULL OR incoming.sequence > (
          SELECT prior.sequence FROM report_intents prior JOIN report_submissions existing
            ON existing.task_id=prior.task_id WHERE existing.report_id=reports.id AND existing.version=reports.current_version)))`)
      .bind(version, reportId, taskId, version),
    ...letter ? await saveBundledLetter(db, msg, letter) : [],
    db.prepare(`UPDATE report_tasks SET status='ready', recovery_message_id=NULL, updated_at=unixepoch()
      WHERE id=? AND status='processing'
      AND EXISTS (SELECT 1 FROM report_submissions WHERE version=? AND report_json IS NOT NULL)
      AND EXISTS (SELECT 1 FROM reports r JOIN report_submissions current ON current.version=r.current_version AND current.report_id=r.id
        JOIN report_intents chosen ON chosen.task_id=current.task_id
        WHERE r.id=? AND chosen.sequence >= (SELECT sequence FROM report_intents WHERE task_id=?))`)
      .bind(taskId, version, reportId, taskId),
    db.prepare('SELECT status FROM report_tasks WHERE id=?').bind(taskId),
  ])
  if (results.at(-1)?.results[0]?.status === 'expired') return
  if (results.at(-1)?.results[0]?.status !== 'ready') throw new Error('NOT_PERSISTED')
}

async function markFailed(db: D1Database, msg: Receipt) {
  await db.prepare(`UPDATE report_tasks SET status='failed', token_hash=NULL, recovery_message_id=NULL, updated_at=unixepoch()
    WHERE EXISTS (SELECT 1 FROM reports WHERE id=report_tasks.report_id AND deleting=0) AND id=? AND status IN ('awaiting_upload','queued','processing')
    AND EXISTS (SELECT 1 FROM report_submissions WHERE task_id=report_tasks.id
      AND message_id=? AND digest=? AND submitted_at=? AND report_json IS NULL)`)
    .bind(msg.taskId, msg.messageId, msg.digest, msg.submittedAt).run()
}

// DLQ is evidence of exhausted delivery, not an instruction to replay the body.
// Conditional writes also make duplicate, completed and retired receipts no-ops.
async function settleFailure(db: D1Database, receipt: z.infer<typeof envelope>) {
  if (receipt.type === 'letter_submission') await failLetter(db, receipt)
  else await markFailed(db, receipt)
}

export async function consume(batch: MessageBatch<string>, env: Pick<WrappedEnv, 'WRAPPED_DB'>) {
  const dead = batch.queue === deadQueue
  const started = Date.now()
  let retries = 0
  let exhausted = 0
  let unreconciled = 0
  for (const [i, delivery] of batch.messages.entries()) {
    let receipt: z.infer<typeof envelope> | undefined
    try {
      if (i >= 10 || typeof delivery.body !== 'string' || utf8Bytes(delivery.body) > messageByteLimit) {
        throw new Error('INVALID_DELIVERY')
      }
      const msg = envelope.parse(JSON.parse(delivery.body))
      receipt = msg
      if (dead) await settleFailure(env.WRAPPED_DB, msg)
      else if (msg.type === 'letter_submission') await processLetter(env.WRAPPED_DB, msg)
      else await processOne(env.WRAPPED_DB, msg)
      delivery.ack()
    }
    catch {
      retries++
      if (dead) {
        unreconciled++
        delivery.retry({ delaySeconds: 1800 })
        continue
      }
      if (delivery.attempts >= 4) {
        exhausted++
        if (receipt) {
          try { await settleFailure(env.WRAPPED_DB, receipt) }
          catch { unreconciled++ }
        }
        else unreconciled++
      }
      // Do not ack even the last failure. Cloudflare routes it to the DLQ.
      delivery.retry({ delaySeconds: 30 })
    }
  }
  console.info('report_batch', {
    dead, count: batch.messages.length, retries, exhausted, unreconciled,
    elapsedMs: Date.now() - started, backlog: batch.metadata?.metrics?.backlogCount,
  })
}
