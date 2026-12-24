import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, beforeEach, test } from 'node:test'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { products } from '../shared/wrapped/products.ts'
import { createTask, getTask, reissueToken, verifySubmissionToken } from './home/server/services/report-tasks.ts'

let sqlite: DatabaseSync
let db: Parameters<typeof createTask>[0]
const now = new Date('2026-12-23T12:00:00Z')
const owner = 'user_a'
const later = new Date(now.getTime() + 1800000)

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync('scripts/home/drizzle/0000_report_tasks.sql', 'utf8'))
  sqlite.exec(readFileSync('scripts/home/drizzle/0001_report_upload.sql', 'utf8'))
  sqlite.exec(readFileSync('scripts/home/drizzle/0002_report_letters.sql', 'utf8'))
  sqlite.exec(readFileSync('scripts/home/drizzle/0003_reliability.sql', 'utf8'))
  sqlite.exec(readFileSync('scripts/home/drizzle/0004_single_agent_reports.sql', 'utf8'))
  sqlite.exec(readFileSync('scripts/home/drizzle/0005_report_deletion.sql', 'utf8'))
  sqlite.exec(readFileSync('scripts/home/drizzle/0006_deletion_schedule.sql', 'utf8'))
  const query = (sql: string, params: SQLInputValue[]) => {
    const stmt = sqlite.prepare(sql)
    stmt.setReturnArrays(true)
    return { rows: stmt.all(...params) }
  }
  db = drizzle(async (sql, params) => query(sql, params), async (batch) => {
    sqlite.exec('BEGIN')
    try {
      const result = batch.map(q => query(q.sql, q.params))
      sqlite.exec('COMMIT')
      return result
    }
    catch (error) {
      sqlite.exec('ROLLBACK')
      throw error
    }
  }) as unknown as typeof db
})
afterEach(() => sqlite.close())

test('same-source concurrent creation issues once and never returns the hash or owner', async () => {
  const results = await Promise.all(Array.from({ length: 6 }, () => createTask(db, owner, 'codex', now)))
  const first = results.find(t => !t.reused)!
  assert.equal(new Set(results.map(t => t.taskId)).size, 1)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM reports').get()!.n, 1)
  assert.throws(() => sqlite.exec(`INSERT INTO reports(id,clerk_user_id,year,agent,share_id,created_at,updated_at)
    SELECT 'duplicate',clerk_user_id,year,agent,'duplicate-share',0,0 FROM reports`), /UNIQUE/)
  assert.throws(() => sqlite.exec(`INSERT INTO reports(id,clerk_user_id,year,agent,share_id,created_at,updated_at)
    VALUES ('invalid','other',2026,'all','invalid-share',0,0)`), /CHECK/)
  assert.equal(results.filter(t => 'submissionToken' in t).length, 1)
  assert.equal(first.status, 'awaiting_upload')
  assert.deepEqual(first.expiresAt, later)
  const status = await getTask(db, owner, first.taskId, now)
  assert.ok(status)
  for (const item of [...results, status]) {
    for (const field of ['tokenHash', 'clerkUserId', 'shareId']) assert.ok(!(field in item))
  }
  assert.ok(!('submissionToken' in status))
  const row = sqlite.prepare('SELECT token_hash FROM report_tasks').get()!
  assert.match(String(row.token_hash), /^[a-f0-9]{64}$/)
  assert.ok(row.token_hash !== first.submissionToken)
})

test('one private report per year, owner and product, independent stable public id', async () => {
  await assert.rejects(createTask(db, owner, 'all', now), /INVALID_AGENT/)
  const rows = await Promise.all(products.map(agent => createTask(db, owner, agent, now)))
  assert.equal(new Set(rows.map(t => t.reportId)).size, 4)
  assert.equal(new Set(rows.map(t => t.taskId)).size, 4)
  const first = rows[0]!
  const report = sqlite.prepare('SELECT * FROM reports WHERE id=?').get(first.reportId)!
  assert.equal(report.is_public, 0)
  assert.equal(report.status, 'draft')
  assert.ok(![first.reportId, first.taskId, first.submissionToken].includes(String(report.share_id)))
  assert.equal(sqlite.prepare('SELECT count(DISTINCT share_id) AS n FROM reports').get()!.n, 4)
  const other = await createTask(db, 'user_b', 'codex', now)
  assert.notEqual(other.reportId, first.reportId)
  assert.ok(!await getTask(db, 'user_b', first.taskId, now))
  assert.equal((await reissueToken(db, 'user_b', first.taskId, 1, now)).error, 'NOT_FOUND')
  assert.throws(() => sqlite.prepare('UPDATE report_tasks SET report_id=? WHERE id=?').run(other.reportId, first.taskId))
  assert.throws(() => sqlite.exec('UPDATE reports SET is_public=1'))
  sqlite.exec("UPDATE reports SET status='ready', is_public=1")
  sqlite.exec("UPDATE report_tasks SET status='ready', token_hash=NULL")
  const next = await createTask(db, owner, 'codex', later, first.reportId)
  assert.notEqual(next.taskId, first.taskId)
  assert.equal(next.reportId, first.reportId)
  assert.equal(sqlite.prepare('SELECT share_id FROM reports WHERE id=?').get(first.reportId)?.share_id, report.share_id)
  assert.equal(sqlite.prepare('SELECT status FROM reports WHERE id=?').get(first.reportId)?.status, 'ready')
})

test('verification binds user, agent, year and task; rotation is conditional and revokes immediately', async () => {
  const task = await createTask(db, owner, 'codex', now)
  const token = task.submissionToken!
  const scope = { id: task.taskId, clerkUserId: owner, year: task.year, agent: task.agent }
  assert.ok(await verifySubmissionToken(db, scope, token, now))
  for (const changed of [{ id: crypto.randomUUID() }, { clerkUserId: 'user_b' }, { year: 2025 }, { agent: 'grok' as const }]) {
    assert.ok(!await verifySubmissionToken(db, { ...scope, ...changed }, token, now))
  }
  assert.ok(!await verifySubmissionToken(db, scope, 'invalid', now))
  const results = await Promise.all([1, 1].map(v => reissueToken(db, owner, task.taskId, v, now)))
  assert.equal(results.filter(t => t.error === 'TASK_CONFLICT').length, 1)
  const renewed = results.find(t => !t.error)!
  assert.equal(renewed.tokenVersion, 2)
  assert.ok(!await verifySubmissionToken(db, scope, token, now))
  assert.ok(await verifySubmissionToken(db, scope, renewed.submissionToken!, now))
  sqlite.exec("UPDATE report_tasks SET status='queued', token_hash=NULL")
  assert.ok(!await verifySubmissionToken(db, scope, renewed.submissionToken!, now))
  assert.equal((await reissueToken(db, owner, task.taskId, 2, now)).error, 'TASK_CONFLICT')
  assert.equal((await createTask(db, owner, 'codex', later)).status, 'queued')
})

test('expired tokens fail without a cron job; renew in place or replace permanently', async () => {
  const first = await createTask(db, owner, 'claude', now)
  const scope = { id: first.taskId, clerkUserId: owner, year: first.year, agent: first.agent }
  assert.ok(!await verifySubmissionToken(db, scope, first.submissionToken!, later))
  assert.equal((await getTask(db, owner, first.taskId, later))?.status, 'expired')
  const renewed = await reissueToken(db, owner, first.taskId, 1, later)
  assert.ok(await verifySubmissionToken(db, scope, renewed.submissionToken!, later))
  const next = await createTask(db, owner, 'claude', renewed.expiresAt!, first.reportId)
  assert.notEqual(next.taskId, first.taskId)
  assert.equal(next.reportId, first.reportId)
  assert.equal((await reissueToken(db, owner, first.taskId, 2, renewed.expiresAt!)).error, 'TASK_CONFLICT')
  assert.equal(sqlite.prepare('SELECT token_hash FROM report_tasks WHERE id=?').get(first.taskId)?.token_hash, null)
})
