import { sha256 } from '../credential.ts'
import { failure, headers, readJson } from '../request.ts'
import type { UploadEnv } from '../request.ts'
import { uuid } from '../submission.ts'
import type { Receipt } from '../submission.ts'
import { activeSlot, letterHash } from './scope.ts'
import type { Scope, Status } from './scope.ts'
import { letterByteLimit, parseLetter } from './content.ts'

type Row = Scope & { hash: string, status: Status, digest: string | null, dispatchUntil: number | null }

function accepted(taskId: string, status: Status) {
  if (status === 'failed') return failure(409, 'TASK_FAILED')
  if (!['queued', 'processing', 'received'].includes(status)) return failure(503, 'RETRY_SUBMISSION', 30)
  return Response.json({ success: true, data: { taskId, status } }, { status: 202, headers })
}

async function submit(request: Request, env: UploadEnv, taskId: string) {
  if (request.method !== 'POST') return failure(405, 'POST_REQUIRED')
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  if (!(await env.UPLOAD_IP.limit({ key: 'letter:' + ip })).success) return failure(429, 'RATE_LIMITED', 60)
  if (new URL(request.url).search || !uuid.test(taskId)) return failure(400, 'INVALID_REQUEST')
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? '')
    || request.headers.has('content-encoding')) return failure(415, 'JSON_REQUIRED')
  if (Number(request.headers.get('content-length')) > letterByteLimit) return failure(413, 'LETTER_TOO_LARGE')
  const token = /^Bearer (ctl1_[0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return failure(401, 'INVALID_TOKEN')
  const db = env.WRAPPED_DB
  const task = await db.prepare(`SELECT id, report_id AS reportId, year, version, agent, clerk_user_id AS clerkUserId,
    token_version AS tokenVersion, token_hash AS hash, status, digest, expires_at AS expiresAt, dispatch_until AS dispatchUntil
    FROM letter_tasks WHERE id=? AND ${activeSlot}`).bind(taskId).first<Row>()
  if (!task || await letterHash(task, token) !== task.hash) return failure(401, 'INVALID_TOKEN')
  if (task.expiresAt <= Date.now() / 1000) return failure(401, 'TOKEN_EXPIRED')
  if (!(await env.UPLOAD_TASK.limit({ key: taskId })).success) return failure(429, 'RATE_LIMITED', 60)
  // Explicit sender acknowledgement, never treated as proof of identity.
  if (request.headers.get('X-Letter-Confirmed') !== 'true') return failure(400, 'CONFIRMATION_REQUIRED')
  const body = await readJson(request, letterByteLimit, 'LETTER_TOO_LARGE')
  if (body instanceof Response) return body
  const letter = parseLetter(body.input)
  if (!letter) return failure(422, 'INVALID_LETTER')
  if (letter.agent !== task.agent) return failure(403, 'WRONG_AGENT')
  const digest = await sha256(JSON.stringify(letter))
  if (task.digest && task.digest !== digest) return failure(409, 'CONTENT_CONFLICT')
  if (task.status !== 'awaiting_letter') return accepted(taskId, task.status)
  if (task.dispatchUntil && task.dispatchUntil > Date.now() / 1000) return failure(409, 'DISPATCH_PENDING', 30)
  if (!(await env.UPLOAD_ADMISSION.limit({ key: 'letters' })).success) return failure(429, 'BUSY', 10)
  if ((await env.REPORT_QUEUE.metrics()).backlogCount >= 5000) return failure(503, 'QUEUE_BUSY', 60)

  const receipt = await db.prepare(`UPDATE letter_tasks SET message_id=coalesce(message_id,?), digest=?,
    submitted_at=coalesce(submitted_at,unixepoch()), dispatch_until=unixepoch()+30, updated_at=unixepoch()
    WHERE id=? AND token_hash=? AND status='awaiting_letter' AND expires_at>unixepoch()
    AND (digest IS NULL OR digest=?) AND coalesce(dispatch_until,0)<=unixepoch() AND ${activeSlot}
    RETURNING id AS taskId, message_id AS messageId, digest, submitted_at AS submittedAt`)
    .bind(crypto.randomUUID(), digest, taskId, task.hash, digest).first<Receipt>()
  if (!receipt) return failure(409, 'TASK_CONFLICT', 30)
  await env.REPORT_QUEUE.send(JSON.stringify({ type: 'letter_submission', ...receipt, letter }), { contentType: 'text' })
  const [, current] = await db.batch<{ status: Status }>([
    db.prepare(`UPDATE letter_tasks SET status='queued', updated_at=unixepoch()
      WHERE id=? AND message_id=? AND status='awaiting_letter'`).bind(taskId, receipt.messageId),
    db.prepare(`SELECT status FROM letter_tasks WHERE id=? AND message_id=? AND token_version=?
      AND token_hash=? AND expires_at>unixepoch()`).bind(taskId, receipt.messageId, task.tokenVersion, task.hash),
  ])
  const row = current?.results[0]
  return row ? accepted(taskId, row.status) : failure(401, 'INVALID_TOKEN')
}

export async function uploadLetter(request: Request, env: UploadEnv, taskId: string) {
  try { return await submit(request, env, taskId) }
  catch { return failure(503, 'RETRY_SUBMISSION', 30) }
}
