import { reportByteLimit, utf8Bytes } from '../../shared/wrapped/size.ts'
import { combinedId, type BundledLetter } from './letters/bundled.ts'
import { letterByteLimit, parseLetter } from './letters/content.ts'
import { digest } from './credential.ts'
import { matchesReceipt, markQueued, messageByteLimit, normalize, uuid } from './submission.ts'
import type { Receipt, Task } from './submission.ts'

import { failure, headers, readJson } from './request.ts'
import type { UploadEnv } from './request.ts'

type Row = Task & { messageId: string | null, hash: string, expires: number, digest: string | null, dispatchUntil: number | null }

function accepted(taskId: string, status: Task['status']) {
  if (status === 'failed') return failure(409, 'TASK_FAILED')
  if (!['queued', 'processing', 'ready'].includes(status)) return failure(503, 'RETRY_SUBMISSION', 30)
  return Response.json({ success: true, data: { taskId, status } }, { status: 202, headers })
}

async function submit(request: Request, env: UploadEnv, taskId: string) {
  if (request.method !== 'POST') return failure(405, 'POST_REQUIRED')
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  if (!(await env.UPLOAD_IP.limit({ key: ip })).success) return failure(429, 'RATE_LIMITED', 60)
  if (new URL(request.url).search || !uuid.test(taskId)) return failure(400, 'INVALID_REQUEST')
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? '')
    || request.headers.has('content-encoding')) return failure(415, 'JSON_REQUIRED')
  const confirmation = request.headers.get('X-Letter-Confirmed')
  const limit = confirmation === 'true' ? reportByteLimit + letterByteLimit + 32 : reportByteLimit
  if (Number(request.headers.get('content-length')) > limit) return failure(413, 'REPORT_TOO_LARGE')
  const token = /^Bearer (ctw1_[0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return failure(401, 'INVALID_TOKEN')

  const db = env.WRAPPED_DB
  const task = await db.prepare(`SELECT t.id, t.year, t.agent, t.clerk_user_id AS clerkUserId, t.status,
      CASE WHEN t.status='awaiting_upload' THEN t.token_hash
        WHEN t.status<>'expired' AND s.receipt_version=t.token_version THEN s.receipt_hash END AS hash, t.expires_at AS expires, s.digest, s.message_id AS messageId, s.dispatch_until AS dispatchUntil
    FROM report_tasks t JOIN reports r ON r.id=t.report_id AND r.deleting=0
      AND (r.agent=t.agent OR r.agent='legacy' AND (r.legacy_archived=1 OR t.agent='all'))
      LEFT JOIN report_submissions s ON s.task_id=t.id WHERE t.id=?`).bind(taskId).first<Row>()
  if (!task || !task.hash || await digest(task, token) !== task.hash) return failure(401, 'INVALID_TOKEN')
  if (task.expires <= Date.now() / 1000) return failure(401, 'TOKEN_EXPIRED')
  if (!(await env.UPLOAD_TASK.limit({ key: taskId })).success) return failure(429, 'RATE_LIMITED', 60)
  const body = await readJson(request, limit, 'REPORT_TOO_LARGE')
  if (body instanceof Response) return body
  const input = body.input
  let report = input
  let letter: BundledLetter | undefined
  if (input !== null && typeof input === 'object' && 'letter' in input) {
    if (confirmation !== 'true') return failure(400, 'CONFIRMATION_REQUIRED')
    if (!('report' in input) || Object.keys(input).length !== 2) return failure(422, 'INVALID_REPORT')
    const parsed = parseLetter(input.letter)
    if (!parsed || utf8Bytes(JSON.stringify(parsed)) > letterByteLimit) return failure(422, 'INVALID_LETTER')
    if (parsed.agent !== task.agent) return failure(403, 'WRONG_AGENT')
    report = input.report
    letter = parsed
  }
  else if (body.length > reportByteLimit) return failure(413, 'REPORT_TOO_LARGE')
  const messageId = letter ? await combinedId(taskId, letter) : task.messageId ?? crypto.randomUUID()
  if (task.messageId && (letter ? task.messageId !== messageId : !uuid.test(task.messageId))) {
    return failure(409, 'CONTENT_CONFLICT')
  }
  const result = await normalize(report, task)
  if (result.error === 'SCOPE_MISMATCH' && task.status === 'ready' && task.digest && await matchesReceipt(report, task.digest)) {
    return accepted(taskId, task.status)
  }
  if (result.error) return failure(result.error === 'REPORT_TOO_LARGE' ? 413 : 422, result.error)
  if (task.digest && task.digest !== result.digest) return failure(409, 'CONTENT_CONFLICT')
  if (task.status !== 'awaiting_upload') return accepted(taskId, task.status)
  if (task.dispatchUntil && task.dispatchUntil > Date.now() / 1000) return failure(409, 'DISPATCH_PENDING', 30)
  if (!(await env.UPLOAD_ADMISSION.limit({ key: 'submissions' })).success) return failure(429, 'BUSY', 10)
  const metrics = await env.REPORT_QUEUE.metrics()
  if (metrics.backlogCount >= 5000) return failure(503, 'QUEUE_BUSY', 60)

  // Conditional insertion is the admission point. Only the lease winner sends.
  // After an uncertain send the identical payload can reclaim the same message ID.
  const receipt = await db.prepare(`INSERT INTO report_submissions
      (report_id, task_id, message_id, digest, receipt_hash, receipt_version, submitted_at, dispatch_until)
    SELECT report_id, id, ?, ?, token_hash, token_version, unixepoch(), unixepoch()+30 FROM report_tasks
    WHERE id=? AND token_hash=? AND status='awaiting_upload' AND expires_at>unixepoch()
    ON CONFLICT(task_id) DO UPDATE SET dispatch_until=excluded.dispatch_until, receipt_hash=excluded.receipt_hash,
      receipt_version=excluded.receipt_version
      WHERE report_submissions.digest=excluded.digest AND report_submissions.dispatch_until<=unixepoch()
      AND report_submissions.message_id=excluded.message_id
    RETURNING message_id AS messageId, task_id AS taskId, digest, submitted_at AS submittedAt`)
    .bind(messageId, result.digest, taskId, task.hash).first<Receipt>()
  if (!receipt) return failure(409, 'TASK_CONFLICT', 30)
  const message = JSON.stringify({ type: 'report_submission', ...receipt, report: result.report, letter })
  if (utf8Bytes(message) > messageByteLimit) return failure(413, 'MESSAGE_TOO_LARGE')
  await env.REPORT_QUEUE.send(message, { contentType: 'text' })
  const [, current] = await db.batch<{ status: Task['status'] }>([
    markQueued(db, receipt),
    db.prepare(`SELECT t.status FROM report_tasks t JOIN report_submissions s ON s.task_id=t.id
      WHERE t.id=? AND s.message_id=? AND s.receipt_version=t.token_version
      AND s.receipt_hash=? AND t.expires_at>unixepoch() AND t.status<>'expired'`)
      .bind(taskId, receipt.messageId, task.hash),
  ])
  const row = current?.results[0]
  return row ? accepted(taskId, row.status) : failure(401, 'INVALID_TOKEN')
}

export async function upload(request: Request, env: UploadEnv, taskId: string) {
  try { return await submit(request, env, taskId) }
  catch {
    // Never log the request, credential, D1 parameters or provider errors.
    return failure(503, 'RETRY_SUBMISSION', 30)
  }
}
