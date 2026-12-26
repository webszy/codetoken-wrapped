import { isProduct } from '../../../../shared/wrapped/products.ts'
import { and, eq, gt, lte, sql } from 'drizzle-orm'
import type { DrizzleD1Database } from 'drizzle-orm/d1'
import { accountHash, digest, issue } from '../../credential.ts'
import { recoverySeconds } from '../../recovery.ts'
import { reports, tasks, submissions, intents, homeControl } from '../database/schema.ts'

type Task = typeof tasks.$inferSelect
type Scope = Pick<Task, 'id' | 'clerkUserId' | 'year' | 'agent'>
type Database = DrizzleD1Database
const year = 2026
const fields = {
  taskId: tasks.id, reportId: tasks.reportId, agent: tasks.agent, year: tasks.year,
  status: tasks.status, expiresAt: tasks.expiresAt, tokenVersion: tasks.tokenVersion,
  createdAt: tasks.createdAt, updatedAt: tasks.updatedAt,
}

function owned(clerkUserId: string, id: string) {
  return and(eq(tasks.id, id), eq(tasks.clerkUserId, clerkUserId), eq(tasks.year, year),
    sql`exists (select 1 from reports where id=${tasks.reportId} and deleting=0)`)
}

// Internal only. A positive check is not consumption or authorization for a write.
// The upload endpoint independently compares the hash in the reservation write.
export async function verifySubmissionToken(db: Database, scope: Scope, token: string, now = new Date()) {
  if (!/^ctw1_[0-9a-f]{64}$/.test(token) || scope.year !== year) return false
  const hash = await digest(scope, token)
  const [match] = await db.select({ id: tasks.id }).from(tasks).where(and(
    owned(scope.clerkUserId, scope.id), eq(tasks.agent, scope.agent),
    eq(tasks.status, 'awaiting_upload'), gt(tasks.expiresAt, now), eq(tasks.tokenHash, hash),
  ))
  return !!match
}

export class ReportConflict extends Error {}

export async function createTask(db: Database, clerkUserId: string, agent: Task['agent'], now = new Date(), expectedReportId?: string) {
  if (!isProduct(agent)) throw new Error('INVALID_AGENT')
  const id = crypto.randomUUID()
  const creating = expectedReportId === undefined
  const target = expectedReportId ?? crypto.randomUUID()
  const { token, tokenHash, expiresAt } = await issue({ id, clerkUserId, year, agent }, now)
  const scope = and(eq(reports.clerkUserId, clerkUserId), eq(reports.year, year), eq(reports.agent, agent),
    eq(reports.deleting, false), sql`not exists (select 1 from retired_report_ids where report_id=${reports.id})`)
  const writable = and(scope, eq(reports.id, target))
  const activeSource = and(
    eq(tasks.agent, agent), sql`${tasks.status} in ('awaiting_upload', 'queued', 'processing')`,
    sql`${tasks.reportId} = (${db.select({ id: reports.id }).from(reports).where(creating ? scope : writable)})`,
  )

  // Only a new UUID can receive a Create write. A duplicate may read active
  // metadata, never expire or replace an existing task. Regenerate has no INSERT into reports.
  const timestamp = Math.floor(now.getTime() / 1000)
  // Check in the write itself, including for a JWT issued just before Clerk deletion.
  const begin = creating
    ? db.insert(reports).select(db.select({
        id: sql`${target}`.as('id'), clerkUserId: sql`${clerkUserId}`.as('clerk_user_id'),
        year: sql`${year}`.as('year'), agent: sql`${agent}`.as('agent'), latestTaskId: sql`null`.as('latest_task_id'),
        deleting: sql`0`.as('deleting'), deleteStarted: sql`0`.as('delete_started'), deleteDue: sql`0`.as('delete_due'),
        deleteFailures: sql`0`.as('delete_failures'), deleteLease: sql`0`.as('delete_lease'),
        legacyArchived: sql`0`.as('legacy_archived'), status: sql`'draft'`.as('status'),
        isPublic: sql`0`.as('is_public'), currentVersion: sql`null`.as('current_version'),
        shareId: sql`${crypto.randomUUID()}`.as('share_id'),
        createdAt: sql`${timestamp}`.as('created_at'), updatedAt: sql`${timestamp}`.as('updated_at'),
      }).from(homeControl).where(sql`id=1 AND NOT EXISTS (
        SELECT 1 FROM account_deletions WHERE owner_hash=${await accountHash(clerkUserId)})`))
        .onConflictDoNothing({ target: [reports.clerkUserId, reports.year, reports.agent] })
    : db.update(tasks).set({ status: 'expired', tokenHash: null, updatedAt: now }).where(and(
        activeSource, eq(tasks.status, 'awaiting_upload'), lte(tasks.expiresAt, now),
        sql`not exists (select 1 from report_submissions where task_id = report_tasks.id)`,
      ))
  const [, , [task]] = await db.batch([
    begin,
    db.insert(tasks).select(db.select({
      id: sql`${id}`.as('id'), reportId: reports.id, clerkUserId: reports.clerkUserId, year: reports.year,
      agent: reports.agent, status: sql`'awaiting_upload'`.as('status'), tokenHash: sql`${tokenHash}`.as('token_hash'),
      recoveryMessageId: sql`null`.as('recovery_message_id'), tokenVersion: sql`1`.as('token_version'),
      expiresAt: sql`${Math.floor(expiresAt.getTime() / 1000)}`.as('expires_at'),
      createdAt: sql`${timestamp}`.as('created_at'), updatedAt: sql`${timestamp}`.as('updated_at'),
    }).from(reports).where(writable)).onConflictDoNothing(),
    db.select(fields).from(tasks).where(activeSource),
  ])
  if (!task) throw new ReportConflict()
  if (task.status === 'awaiting_upload' && task.expiresAt <= now) task.status = 'expired'
  return task.taskId === id
    ? { ...task, reused: false, submissionToken: token }
    : { ...task, reused: true }
}

export async function getTask(db: Database, clerkUserId: string, id: string, now = new Date()) {
  const [task] = await db.select({
    ...fields, version: submissions.version, reportVersion: submissions.reportVersion, intentOrder: intents.sequence,
    current: reports.currentVersion, archived: sql<number>`${reports.agent}='legacy'`,
    flagged: sql<number>`coalesce(${tasks.recoveryMessageId}=${submissions.messageId},0)`,
  }).from(tasks)
    .innerJoin(reports, eq(reports.id, tasks.reportId))
    .innerJoin(intents, eq(intents.taskId, tasks.id))
    .leftJoin(submissions, eq(submissions.taskId, tasks.id))
    .where(owned(clerkUserId, id))
  if (!task) return undefined
  const { current, archived, flagged, ...data } = task
  const pending = task.status === 'awaiting_upload'
  const stale = (task.status === 'queued' || task.status === 'processing')
    && (!!flagged || task.updatedAt.getTime() <= now.getTime() - recoverySeconds * 1000)
  if (pending && task.expiresAt <= now) data.status = 'expired'
  return { ...data, isCurrent: task.version !== null && task.version === current,
    readOnly: !!archived, canCancel: !archived && (pending || stale), recoverable: !archived && (stale || task.status === 'failed' || (pending && task.version !== null)) }
}

export async function reissueToken(
  db: Database, clerkUserId: string, id: string, tokenVersion: number, now = new Date(),
) {
  const task = await getTask(db, clerkUserId, id, now)
  if (!task) return { error: 'NOT_FOUND' } as const
  if (task.readOnly) return { error: 'LEGACY_READ_ONLY' } as const
  const { token, tokenHash, expiresAt } = await issue({ id, clerkUserId, year, agent: task.agent }, now)
  // Only an outstanding task can be renewed, including after its deadline.
  // A replacement task permanently retires its predecessor.
  const [updated] = await db.update(tasks).set({
    tokenHash, expiresAt, updatedAt: now, tokenVersion: tokenVersion + 1,
  }).where(and(
    owned(clerkUserId, id), eq(tasks.agent, task.agent), eq(tasks.status, 'awaiting_upload'),
    eq(tasks.tokenVersion, tokenVersion),
    sql`not exists (select 1 from report_submissions where task_id = report_tasks.id
      and dispatch_until > unixepoch())`,
  )).returning(fields)
  if (!updated) return { error: 'TASK_CONFLICT' } as const
  return { ...updated, submissionToken: token }
}

// A cancelled task is terminal. Its immutable submission and intent are retained.
// The next explicit create allocates a new task ID, intent and independent receipt.
export async function cancelTask(db: Database, owner: string, id: string, tokenVersion: number, now = new Date()) {
  const task = await getTask(db, owner, id, now)
  if (!task) return { error: 'NOT_FOUND' } as const
  if (task.readOnly) return { error: 'LEGACY_READ_ONLY' } as const
  if (!task.canCancel) return { error: 'TASK_CONFLICT' } as const
  const cutoff = Math.floor(now.getTime() / 1000) - recoverySeconds
  const [updated] = await db.update(tasks).set({
    status: 'expired', tokenHash: null, tokenVersion: tokenVersion + 1, updatedAt: now, recoveryMessageId: null,
  }).where(and(
    owned(owner, id), eq(tasks.tokenVersion, tokenVersion),
    sql`(${tasks.status}='awaiting_upload' or (${tasks.status} in ('queued','processing')
      and (${tasks.updatedAt}<=${cutoff} or ${tasks.recoveryMessageId}=(select message_id from report_submissions
        where task_id=report_tasks.id))))`,
    sql`not exists (select 1 from report_submissions where task_id=report_tasks.id and report_json is not null)`,
  )).returning(fields)
  if (!updated) return { error: 'TASK_CONFLICT' } as const
  return { ...updated, cancelled: true }
}
