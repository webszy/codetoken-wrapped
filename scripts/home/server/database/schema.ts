import { sql } from 'drizzle-orm'
import { check, foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { products } from '../../letters/scope.ts'
import type { RainAgent } from '../../../../app/constants/rain-content'

export const agents = ['all', ...products] as const satisfies readonly RainAgent[]
export const taskStates = ['awaiting_upload', 'queued', 'processing', 'ready', 'failed', 'expired'] as const

const timestamps = () => ({
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
})

// Report availability is independent of subsequent attempts to refresh it.
export const reports = sqliteTable('reports', {
  id: text('id').primaryKey(),
  clerkUserId: text('clerk_user_id').notNull(),
  year: integer('year').notNull(),
  agent: text('agent', { enum: [...products, 'legacy'] }).notNull().default('legacy'),
  latestTaskId: text('latest_task_id'),
  deleting: integer('deleting', { mode: 'boolean' }).notNull().default(false),
  deleteStarted: integer('delete_started').notNull().default(0),
  deleteDue: integer('delete_due').notNull().default(0),
  deleteFailures: integer('delete_failures').notNull().default(0),
  deleteLease: integer('delete_lease').notNull().default(0),
  legacyArchived: integer('legacy_archived', { mode: 'boolean' }).notNull().default(false),
  status: text('status', { enum: ['draft', 'ready'] }).notNull().default('draft'),
  isPublic: integer('is_public', { mode: 'boolean' }).notNull().default(false),
  currentVersion: integer('current_version'),
  shareId: text('share_id').notNull(),
  ...timestamps(),
}, t => [
  index('reports_public').on(t.isPublic, t.deleting),
  index('reports_delete_due').on(t.deleteDue, t.id).where(sql`${t.deleting}=1`),
  uniqueIndex('reports_owner_year_agent').on(t.clerkUserId, t.year, t.agent),
  check('reports_agent', sql`${t.agent} in ('codex','claude','antigravity','grok','legacy')`),
  check('reports_archive', sql`${t.legacyArchived}=0 or (${t.legacyArchived}=1 and ${t.agent}='legacy')`),
  uniqueIndex('reports_share').on(t.shareId),
  uniqueIndex('reports_task_parent').on(t.id, t.clerkUserId, t.year),
  check('reports_year', sql`${t.year} between 2000 and 2099`),
  check('reports_status', sql`${t.status} in ('draft', 'ready')`),
  check('reports_visibility', sql`${t.isPublic} = 0 or (${t.isPublic} = 1 and ${t.status} = 'ready')`),
])

export const tasks = sqliteTable('report_tasks', {
  id: text('id').primaryKey(),
  reportId: text('report_id').notNull(),
  clerkUserId: text('clerk_user_id').notNull(),
  year: integer('year').notNull(),
  agent: text('agent', { enum: agents }).notNull(),
  status: text('status', { enum: taskStates }).notNull().default('awaiting_upload'),
  tokenHash: text('token_hash'),
  recoveryMessageId: text('recovery_message_id'),
  tokenVersion: integer('token_version').notNull().default(1),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  ...timestamps(),
}, t => [
  foreignKey({
    columns: [t.reportId, t.clerkUserId, t.year],
    foreignColumns: [reports.id, reports.clerkUserId, reports.year],
  }),
  uniqueIndex('tasks_active_report_agent').on(t.reportId, t.agent)
    .where(sql`${t.status} in ('awaiting_upload', 'queued', 'processing')`),
  index('tasks_created').on(t.createdAt),
  index('tasks_outcome').on(t.status, t.updatedAt, t.reportId),
  index('tasks_report_created').on(t.reportId, t.createdAt),
  index('tasks_reconcile').on(t.updatedAt)
    .where(sql`${t.status} in ('queued','processing') and ${t.recoveryMessageId} is null`),
  index('tasks_expiry').on(t.status, t.expiresAt),
  check('tasks_agent', sql`${t.agent} in ('all', 'codex', 'claude', 'antigravity', 'grok')`),
  check('tasks_status', sql`${t.status} in ('awaiting_upload', 'queued', 'processing', 'ready', 'failed', 'expired')`),
  check('tasks_token', sql`(${t.status} = 'awaiting_upload' and ${t.tokenHash} is not null
    and length(${t.tokenHash}) = 64 and ${t.tokenHash} not glob '*[^a-f0-9]*')
    or (${t.status} <> 'awaiting_upload' and ${t.tokenHash} is null)`),
  check('tasks_lifetime', sql`${t.tokenVersion} > 0 and ${t.expiresAt} > ${t.createdAt}`),
])

// Allocated in the task insert transaction, independently of submission IDs.
export const intents = sqliteTable('report_intents', {
  sequence: integer('sequence').primaryKey({ autoIncrement: true }),
  taskId: text('task_id').notNull().unique().references(() => tasks.id),
})

// A reservation contains no report data until its queue delivery commits.
export const submissions = sqliteTable('report_submissions', {
  version: integer('version').primaryKey({ autoIncrement: true }),
  taskId: text('task_id').notNull().unique().references(() => tasks.id),
  reportId: text('report_id').references(() => reports.id),
  reportVersion: integer('report_version'),
  messageId: text('message_id').notNull().unique(),
  digest: text('digest').notNull(),
  receiptVersion: integer('receipt_version').notNull().default(1),
  receiptHash: text('receipt_hash').notNull(),
  submittedAt: integer('submitted_at').notNull(),
  dispatchUntil: integer('dispatch_until').notNull(),
  reportJson: text('report_json'),
}, t => [
  uniqueIndex('submissions_local_version').on(t.reportId, t.reportVersion),
  check('submission_report_version', sql`${t.reportVersion}>0`),
  index('submissions_received').on(t.submittedAt, t.taskId),
  index('submissions_report_version').on(t.reportId, t.version).where(sql`${t.reportJson} is not null`),
  check('submission_hashes', sql`length(${t.digest}) = 64 and length(${t.receiptHash}) = 64`),
  check('submission_bytes', sql`${t.reportJson} is null or length(cast(${t.reportJson} as blob)) <= 110000`),
])

const letterStates = ['awaiting_letter', 'queued', 'processing', 'received', 'failed'] as const
const letterScope = () => ({
  reportId: text('report_id').notNull(),
  year: integer('year').notNull(),
  version: integer('version').notNull().references(() => submissions.version),
  agent: text('agent', { enum: products }).notNull(),
})

// Each slot retains its receipt for idempotent retries. No prose in the task.
export const letterTasks = sqliteTable('letter_tasks', {
  id: text('id').primaryKey(),
  ...letterScope(),
  clerkUserId: text('clerk_user_id').notNull(),
  status: text('status', { enum: letterStates }).notNull().default('awaiting_letter'),
  tokenHash: text('token_hash').notNull(),
  recoveryMessageId: text('recovery_message_id'),
  tokenVersion: integer('token_version').notNull().default(1),
  expiresAt: integer('expires_at').notNull(),
  messageId: text('message_id').unique(),
  digest: text('digest'),
  submittedAt: integer('submitted_at'),
  dispatchUntil: integer('dispatch_until'),
  ...timestamps(),
}, t => [
  foreignKey({ columns: [t.reportId, t.clerkUserId, t.year], foreignColumns: [reports.id, reports.clerkUserId, reports.year] }),
  index('letters_reconcile').on(t.updatedAt)
    .where(sql`${t.status} in ('queued','processing') and ${t.recoveryMessageId} is null`),
  index('letter_tasks_version').on(t.version),
  uniqueIndex('letter_task_slot').on(t.reportId, t.version, t.agent),
  uniqueIndex('letter_task_parent').on(t.id, t.reportId, t.year, t.version, t.agent),
  check('letter_product', sql`${t.agent} in ('codex','claude','antigravity','grok')`),
  check('letter_state', sql`${t.status} in ('awaiting_letter','queued','processing','received','failed')`),
  check('letter_credential', sql`length(${t.tokenHash})=64 and ${t.tokenVersion}>0 and ${t.expiresAt}>${t.createdAt}`),
  check('letter_dispatch', sql`(${t.status}='awaiting_letter' and ${t.messageId} is null and ${t.digest} is null
    and ${t.submittedAt} is null and ${t.dispatchUntil} is null) or
    (${t.messageId} is not null and ${t.digest} is not null and length(${t.digest})=64
    and ${t.submittedAt} is not null and ${t.dispatchUntil} is not null)`),
])

export const letters = sqliteTable('report_letters', {
  id: text('id').primaryKey(),
  taskId: text('task_id').notNull(),
  ...letterScope(),
  isPublic: integer('is_public', { mode: 'boolean' }).notNull().default(false),
  retrospective: text('retrospective').notNull(),
  outlook: text('outlook').notNull(),
  language: text('language').notNull(),
  status: text('status', { enum: ['received'] }).notNull().default('received'),
  ...timestamps(),
}, t => [
  foreignKey({
    columns: [t.taskId, t.reportId, t.year, t.version, t.agent],
    foreignColumns: [letterTasks.id, letterTasks.reportId, letterTasks.year, letterTasks.version, letterTasks.agent],
  }),
  index('report_letters_version').on(t.version),
  uniqueIndex('letter_slot').on(t.reportId, t.version, t.agent),
  check('letter_received', sql`${t.status}='received'`),
  check('letter_size', sql`length(${t.retrospective}) between 1 and 200 and length(${t.outlook}) between 1 and 200
    and length(${t.language}) between 2 and 35`),
])

// Only the invalidated public identifiers survive a completed deletion.
export const retiredReports = sqliteTable('retired_report_ids', {
  reportId: text('report_id').primaryKey(),
  shareId: text('share_id').notNull().unique(),
})

// One independent row survives report retirement. Never store a task or credential here.
export const homeControl = sqliteTable('home_control', {
  id: integer('id').primaryKey(),
  generation: integer('generation').notNull().default(0),
  due: integer('due').notNull().default(0),
  reportId: text('report_id').notNull().default(''),
  writesBlocked: integer('writes_blocked').notNull().default(0),
}, t => [
  check('control_singleton', sql`${t.id}=1`),
  check('control_generation', sql`typeof(${t.generation})='integer' and ${t.generation} between 0 and 9007199254740991`),
  check('control_due', sql`typeof(${t.due})='integer' and ${t.due} between 0 and 9007199254740991`),
  check('control_blocked', sql`${t.writesBlocked} in (0,1)`),
])

// The immutable share ID (or the independent official slug) spans all versions.
export const engagement = sqliteTable('report_engagement', {
  shareChangedAt: integer('share_changed_at'),
  target: text('target').primaryKey(),
  views: integer('views').notNull().default(0),
  likes: integer('likes').notNull().default(0),
}, t => [
  index('sharing_changes').on(t.shareChangedAt).where(sql`${t.shareChangedAt} is not null`),
  check('engagement_counts', sql`${t.views}>=0 AND ${t.likes}>=0`),
])

const visitorKey = () => ({
  target: text('target').notNull().references(() => engagement.target, { onDelete: 'cascade' }),
  visitor: text('visitor').notNull(),
})

export const views = sqliteTable('report_views', {
  ...visitorKey(),
  channel: text('channel'),
  recordedAt: integer('recorded_at'),
  day: integer('day').notNull(),
}, t => [
  primaryKey({ columns: [t.target, t.visitor, t.day] }),
  index('view_expiry').on(t.day),
])

export const likes = sqliteTable('report_likes', visitorKey(), t => [
  primaryKey({ columns: [t.target, t.visitor] }),
])

// A missing historical channel is distinct from a measured direct visit.
export const distributionDaily = sqliteTable('distribution_daily', {
  target: text('target').notNull().references(() => engagement.target, { onDelete: 'cascade' }),
  day: integer('day').notNull(),
  channel: text('channel').notNull(),
  views: integer('views').notNull().default(0),
  added: integer('added').notNull().default(0),
  removed: integer('removed').notNull().default(0),
}, t => [
  primaryKey({ columns: [t.target, t.day, t.channel] }),
  index('distribution_days').on(t.day),
])

export const referrals = sqliteTable('report_referrals', {
  taskId: text('task_id').primaryKey().references(() => tasks.id, { onDelete: 'cascade' }),
  target: text('target').notNull().references(() => engagement.target, { onDelete: 'cascade' }),
}, t => [index('referrals_target').on(t.target)])

export const deletedDaily = sqliteTable('deleted_daily', {
  day: integer('day').primaryKey(),
  deleted: integer('deleted').notNull(),
})

export const analyticsCoverage = sqliteTable('analytics_coverage', {
  id: integer('id').primaryKey(),
  startedAt: integer('started_at').notNull(),
})

// Only unfinished deletions need a Clerk ID. Once cleared, due is the expiry
// of the short-lived guard against requests carrying an old session token.
export const accountDeletions = sqliteTable('account_deletions', {
  ownerHash: text('owner_hash').primaryKey(),
  clerkUserId: text('clerk_user_id').unique(),
  cursor: text('cursor').notNull().default(''),
  due: integer('due').notNull().default(0),
  lease: integer('lease').notNull().default(0),
}, t => [
  index('account_deletions_due').on(t.due, t.ownerHash),
  check('deletion_owner_hash', sql`length(${t.ownerHash})=64 AND ${t.ownerHash} NOT GLOB '*[^0-9a-f]*'`),
  check('deletion_due', sql`typeof(${t.due})='integer' AND ${t.due}>=0`),
  check('deletion_lease', sql`typeof(${t.lease})='integer' AND ${t.lease}>=0`),
])
