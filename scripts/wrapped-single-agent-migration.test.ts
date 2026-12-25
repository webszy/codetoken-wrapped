import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { drizzle } from 'drizzle-orm/d1'
import { sha256 } from './home/credential.ts'
import { collection, createLetterTask } from './home/letters/owner.ts'
import { reportHistory, reportOverviews } from './home/server/services/report-access.ts'
import { getReportBody } from './home/server/services/report-body.ts'
import { createTask, getTask } from './home/server/services/report-tasks.ts'
import { synthetic } from './home/synthetic.ts'
import { deadQueue } from './home/recovery.ts'
import { uploadLetter } from './home/letters/upload.ts'
import { sample } from './home/synthetic-letters.ts'
import { fixture } from './home/test-fixture.ts'
import { upload } from './home/upload.ts'

const migration = readFileSync('scripts/home/drizzle/0004_single_agent_reports.sql', 'utf8')
function installOverviewSchema(db: DatabaseSync) {
  for (const step of ['0007_home_control', '0008_letter_visibility', '0009_engagement', '0010_business_analytics']) {
    db.exec(readFileSync('scripts/home/drizzle/' + step + '.sql', 'utf8'))
  }
}

const tables = ['reports', 'report_tasks', 'report_intents', 'report_submissions', 'letter_tasks', 'report_letters']

function historicalRows(db: DatabaseSync) {
  // Compare all original columns, including body bytes, credentials and message identity,
  // without writing the contents to a log or to disk.
  return tables.map((table) => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name)
      .filter(name => !['legacy_archived', 'report_version'].includes(String(name))
        && !(table === 'reports' && ['agent', 'deleting', 'latest_task_id', 'delete_due', 'delete_lease', 'delete_started', 'delete_failures'].includes(String(name))) && !(table === 'report_submissions' && name === 'report_id'))
    return db.prepare(`SELECT ${columns.join(',')} FROM ${table} ORDER BY rowid`).all()
  })
}

for (const mixed of [false, true]) {
  test('0004 preserves historical rows and consumes outstanding deliveries on the original ' + (mixed ? 'archive' : 'product'), async (t) => {
    const f = await fixture(t, 3)
    const { sql, env } = f
    const db = env.WRAPPED_DB
    const orm = drizzle(db)
    const body = synthetic(1, 2, false, 1)
    const json = JSON.stringify(body)
    const digest = await sha256(json)
    let currentTask = f.id
    // A previously published history with non-contiguous public version identifiers.
    for (const version of [5, 9]) {
      const task = version === 5 ? f : await f.task('codex')
      currentTask = task.id
      sql.prepare(`INSERT INTO report_submissions(version,task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until,report_json)
        SELECT ?,id,?,?,token_hash,10,10,? FROM report_tasks WHERE id=?`)
        .run(version, crypto.randomUUID(), digest, json, task.id)
      sql.prepare("UPDATE report_tasks SET status='ready',token_hash=NULL WHERE id=?").run(task.id)
      sql.prepare("UPDATE reports SET status='ready',current_version=? WHERE id='annual'").run(version)
    }
    const next = await f.task(mixed ? 'all' : 'codex')
    const messageId = crypto.randomUUID()
    const queuedBody = mixed ? synthetic(5, 2, false, 1) : body
    const queuedDigest = await sha256(JSON.stringify(queuedBody))
    sql.prepare(`INSERT INTO report_submissions(task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until)
      SELECT id,?,?,token_hash,11,12 FROM report_tasks WHERE id=?`).run(messageId, queuedDigest, next.id)
    sql.prepare("UPDATE report_tasks SET status='queued',token_hash=NULL WHERE id=?").run(next.id)
    const statsMessage = JSON.stringify({ taskId: next.id, messageId, digest: queuedDigest, submittedAt: 11, report: queuedBody })
    const letter = sample('codex')
    const letterDigest = await sha256(JSON.stringify(letter))
    const letterId = crypto.randomUUID()
    const letterMessageId = crypto.randomUUID()
    const pendingLetter = JSON.stringify({ type: 'letter_submission', taskId: letterId, messageId: letterMessageId,
      digest: letterDigest, submittedAt: 11, letter })
    for (const [version, id, message, state] of [[5, 'old-letter', 'old-message', 'received'], [9, letterId, letterMessageId, 'queued']] as const) {
      sql.prepare(`INSERT INTO letter_tasks(id,report_id,year,version,agent,clerk_user_id,status,token_hash,expires_at,
        message_id,digest,submitted_at,dispatch_until,created_at,updated_at)
        VALUES (?,'annual',2026,?,'codex','owner',?,?,100,?,?,11,12,0,0)`).run(id, version, state, digest, message, letterDigest)
    }
    sql.prepare(`INSERT INTO report_letters VALUES ('received','old-letter','annual',2026,5,'codex',?,?,?,'received',0,0)`)
      .run(letter.retrospective, letter.outlook, letter.language)
    const before = await sha256(JSON.stringify(historicalRows(sql)))
    sql.exec('BEGIN')
    sql.exec(migration)
    sql.exec(readFileSync('scripts/home/drizzle/0005_report_deletion.sql', 'utf8'))
    sql.exec(readFileSync('scripts/home/drizzle/0006_deletion_schedule.sql', 'utf8'))
    sql.exec('COMMIT')
    assert.equal(await sha256(JSON.stringify(historicalRows(sql))), before)
    assert.deepEqual(historicalRows(sql).map(rows => rows.length), [1, 3, 3, 3, 2, 1])
    assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])
    installOverviewSchema(sql)
    const [overview] = await reportOverviews(db, 'owner')
    assert.equal(overview?.agent, mixed ? 'legacy' : 'codex')
    assert.equal(overview?.readOnly, mixed)
    assert.equal(overview?.shareId, 'share')
    assert.equal(overview?.current?.reportVersion, 9)
    assert.equal((await getReportBody(db, 'owner', 'annual', 5, f.id, true))?.version, 5)
    assert.equal((await collection(db, 'owner', 'annual', { taskId: f.id, version: 5 }))?.received, 1)
    assert.equal(await getReportBody(db, 'other', 'annual', 5, f.id, true), null)
    if (mixed) {
      await assert.rejects(createTask(orm, 'owner', 'all'), /INVALID_AGENT/)
      assert.equal((await createLetterTask(db, 'owner', 'annual', 9, 'codex')).error, 'LEGACY_READ_ONLY')
    }
    assert.deepEqual(await f.deliver([pendingLetter, statsMessage, statsMessage, pendingLetter]), ['ack', 'ack', 'ack', 'ack'])
    const latest = await getTask(orm, 'owner', next.id)
    assert.equal(latest?.reportId, 'annual')
    assert.equal(latest?.reportVersion, 10)
    assert.equal(latest?.isCurrent, true)
    assert.equal((await collection(db, 'owner', 'annual', { taskId: currentTask, version: 9 }))?.received, 1)
    const fresh = await createTask(orm, 'owner', 'codex', undefined, mixed ? undefined : 'annual')
    assert.equal(fresh.reportId === 'annual', !mixed)
    const wrongToken = await upload(new Request('https://example.org', { method: 'POST', body: json,
      headers: { Authorization: 'Bearer ' + next.token, 'Content-Type': 'application/json' } }), env, fresh.taskId)
    assert.equal(wrongToken.status, 401)
    const plans: string[] = []
    await reportHistory({ prepare(query) {
      plans.push(...sql.prepare('EXPLAIN QUERY PLAN ' + query).all('owner', 'annual', 11, 11).map(row => String(row.detail)))
      return db.prepare(query)
    } }, 'owner', 'annual', 12)
    assert.ok(plans.some(line => /submissions_report_version.*report_id=\? AND version</.test(line)), plans.join('\n'))
  })
}

test('0004 archives mixed task history and empty reports, fences concurrent archive and new product work', async (t) => {
  const f = await fixture(t, 3)
  const sql = f.sql
  const old = await f.task('all')
  sql.exec("INSERT INTO reports(id,clerk_user_id,year,share_id,created_at,updated_at) VALUES ('empty','other',2026,'other-share',0,0)")
  sql.exec(migration)
  sql.exec(readFileSync('scripts/home/drizzle/0005_report_deletion.sql', 'utf8'))
  sql.exec(readFileSync('scripts/home/drizzle/0006_deletion_schedule.sql', 'utf8'))
  installOverviewSchema(sql)
  assert.deepEqual((await reportOverviews(f.env.WRAPPED_DB, 'other')).map(r => [r.agent, r.readOnly]), [['legacy', true]])
  const db = drizzle(f.env.WRAPPED_DB)
  const next = await createTask(db, 'owner', 'codex')
  assert.notEqual(next.reportId, 'annual')
  assert.equal(next.reused, false)
  assert.equal((await getTask(db, 'owner', f.id))?.status, 'awaiting_upload')
  assert.equal((await getTask(db, 'owner', old.id))?.reportId, 'annual')
  assert.throws(() => sql.prepare('UPDATE report_tasks SET report_id=? WHERE id=?').run(next.reportId, f.id))
  assert.throws(() => sql.prepare("UPDATE reports SET agent='grok' WHERE id=?").run(next.reportId))
  assert.throws(() => sql.exec("UPDATE reports SET current_version=17 WHERE id='annual'"))
})

test('0004 verifies the body even when all historical tasks name one product', async (t) => {
  const f = await fixture(t, 3)
  const body = synthetic(1, 2, false, 1)
  const cases = [
    ['valid', JSON.stringify(body), 'codex'],
    ['mode', JSON.stringify(synthetic(2, 2, false, 1)), 'legacy'],
    ['usage', JSON.stringify({ ...body, models: [{ ...body.models[0], agentId: 'grok-cli' }] }), 'legacy'],
    ['adapter', JSON.stringify(body).replaceAll('codex_token_count','claude_messages'), 'legacy'],
    ['unknown', '{}', 'legacy'],
  ] as const
  for (const [owner, json] of cases) {
    f.sql.prepare('INSERT INTO reports(id,clerk_user_id,year,share_id,created_at,updated_at) VALUES (?,?,2026,?,0,0)').run(owner, owner, owner)
    f.sql.prepare(`INSERT INTO report_tasks(id,report_id,clerk_user_id,year,agent,status,expires_at,created_at,updated_at)
      VALUES (?,?,?,2026,'codex','ready',10,0,0)`).run(owner, owner, owner)
    f.sql.prepare(`INSERT INTO report_submissions(task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until,report_json)
      VALUES (?,?,?, ?,1,1,?)`).run(owner, owner, '0'.repeat(64), '0'.repeat(64), json)
    f.sql.prepare("UPDATE reports SET status='ready',current_version=last_insert_rowid() WHERE id=?").run(owner)
  }
  f.sql.exec(migration)
  f.sql.exec(readFileSync('scripts/home/drizzle/0005_report_deletion.sql', 'utf8'))
  f.sql.exec(readFileSync('scripts/home/drizzle/0006_deletion_schedule.sql', 'utf8'))
  for (const [owner,,expected] of cases) assert.equal(f.sql.prepare('SELECT agent FROM reports WHERE id=?').get(owner)?.agent, expected)
})

test('broken current version aborts the upgrade before any scope or history is changed', async (t) => {
  const { sql } = await fixture(t, 3)
  sql.exec("UPDATE reports SET status='ready',current_version=999")
  const before = await sha256(JSON.stringify(historicalRows(sql)))
  sql.exec('BEGIN')
  assert.throws(() => sql.exec(migration), /CHECK constraint failed/)
  sql.exec('ROLLBACK')
  assert.equal(await sha256(JSON.stringify(historicalRows(sql))), before)
  assert.equal(sql.prepare("SELECT count(*) AS n FROM pragma_table_info('reports') WHERE name='agent'").get()!.n, 0)
})

test('four independently numbered reports fence task credentials, letters, shares and current pointers', async (t) => {
  const { sql, env, deliver, messages } = await fixture(t)
  const orm = drizzle(env.WRAPPED_DB)
  const owner = 'four-products'
  const sources = {
    codex: ['codex_token_count'], claude: ['claude_messages'],
    antigravity: ['antigravity_cli_sqlite', 'antigravity_ide_local'], grok: ['grok_acp'],
  } as const
  const products = Object.keys(sources) as (keyof typeof sources)[]
  const tasks = await Promise.all(products.map(agent => createTask(orm, owner, agent)))
  async function submit(id: string, token: string, body: unknown) {
    return upload(new Request('https://example.org', { method: 'POST', body: JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } }), env, id)
  }
  for (const [i, task] of tasks.entries()) {
    const agent = products[i]!
    const data = synthetic([...sources[agent]], 1, false, 1)
    const otherTask = tasks[(i + 1) % tasks.length]!
    assert.equal((await submit(otherTask.taskId, task.submissionToken!, data)).status, 401)
    assert.equal((await submit(otherTask.taskId, otherTask.submissionToken!, data)).status, 422)
    assert.equal((await submit(task.taskId, task.submissionToken!, data)).status, 202)
  }
  assert.deepEqual(await deliver([...messages].reverse()), products.map(() => 'ack'))
  const initial = await reportOverviews(env.WRAPPED_DB, owner)
  assert.equal(new Set(initial.map(r => r.shareId)).size, 4)
  assert.equal(new Set(initial.map(r => r.reportId)).size, 4)
  for (const report of initial) {
    const other = initial.find(r => r.agent !== report.agent)!
    const { taskId, version, reportVersion } = report.current!
    assert.equal(reportVersion, 1)
    assert.equal(await getReportBody(env.WRAPPED_DB, owner, other.reportId, version, taskId, true), null)
    assert.equal((await createLetterTask(env.WRAPPED_DB, owner, other.reportId, version, 'codex')).error, 'VERSION_CONFLICT')
    const slot = await collection(env.WRAPPED_DB, owner, report.reportId)
    assert.deepEqual(slot?.slots.map(s => s.agent), [report.agent])
    assert.throws(() => sql.prepare('UPDATE reports SET current_version=? WHERE id=?').run(version, other.reportId))
    assert.throws(() => sql.prepare('UPDATE report_submissions SET report_id=? WHERE version=?').run(other.reportId, version))
    assert.equal((await getTask(orm, 'other-owner', taskId)), undefined)
  }
  const codexReport = initial.find(r => r.agent === 'codex')!
  const claudeReport = initial.find(r => r.agent === 'claude')!
  const codexLetter = await createLetterTask(env.WRAPPED_DB, owner, codexReport.reportId, codexReport.current!.version, 'codex')
  const claudeLetter = await createLetterTask(env.WRAPPED_DB, owner, claudeReport.reportId, claudeReport.current!.version, 'claude')
  const crossed = await uploadLetter(new Request('https://example.org', {
    method: 'POST', body: JSON.stringify(sample('claude')),
    headers: { Authorization: 'Bearer ' + codexLetter.submissionToken, 'Content-Type': 'application/json', 'X-Letter-Confirmed': 'true' },
  }), env, claudeLetter.taskId!)
  assert.equal(crossed.status, 401)
  assert.equal(sql.prepare('SELECT count(*) AS n FROM report_letters').get()!.n, 0)
  const codex = await createTask(orm, owner, 'codex', undefined, codexReport.reportId)
  assert.equal(codex.reportId, tasks[0]!.reportId)
  assert.equal((await submit(codex.taskId, codex.submissionToken!, synthetic(1, 2, false, 2))).status, 202)
  assert.deepEqual(await deliver(messages.slice(-1)), ['ack'])
  const refreshed = await reportOverviews(env.WRAPPED_DB, owner)
  assert.deepEqual(refreshed.map(r => [r.reportId, r.shareId]), initial.map(r => [r.reportId, r.shareId]))
  assert.equal(refreshed.find(r => r.agent === 'codex')?.current?.reportVersion, 2)
  assert.deepEqual(refreshed.filter(r => r.agent !== 'codex'), initial.filter(r => r.agent !== 'codex'))
  const failed = await createTask(orm, owner, 'codex', undefined, codexReport.reportId)
  assert.equal((await submit(failed.taskId, failed.submissionToken!, synthetic(1, 2, false, 3))).status, 202)
  assert.deepEqual(await deliver(messages.slice(-1), 1, deadQueue), ['ack'])
  assert.equal((await getTask(orm, owner, failed.taskId))?.status, 'failed')
  assert.deepEqual((await reportOverviews(env.WRAPPED_DB, owner)).map(r => r.current), refreshed.map(r => r.current))
})

test('one overview finds every archived source even after the latest attempt closes', async (t) => {
  const f = await fixture(t, 3, 'all')
  const codex = await f.task('codex')
  const latest = await f.task('claude')
  f.sql.prepare('UPDATE report_tasks SET expires_at=1 WHERE id=?').run(f.id)
  f.sql.prepare("UPDATE report_tasks SET status='queued',token_hash=NULL WHERE id=?").run(codex.id)
  f.sql.prepare("UPDATE report_tasks SET status='expired',token_hash=NULL WHERE id=?").run(latest.id)
  f.sql.exec(migration)
  f.sql.exec(readFileSync('scripts/home/drizzle/0005_report_deletion.sql', 'utf8'))
  f.sql.exec(readFileSync('scripts/home/drizzle/0006_deletion_schedule.sql', 'utf8'))
  const db = f.env.WRAPPED_DB
  let reads = 0
  installOverviewSchema(f.sql)
  const [archive] = await reportOverviews({ prepare(query) {
    reads++
    assert.ok(f.sql.prepare('EXPLAIN QUERY PLAN ' + query).all('owner').some(r => String(r.detail).includes('tasks_active_report_agent')))
    return db.prepare(query)
  } }, 'owner')
  assert.equal(reads, 1)
  assert.deepEqual(archive!.tasks.map(task => [task.agent, task.status, task.credentialExpired]), [
    ['all', 'awaiting_upload', true], ['codex', 'queued', false],
  ])
  const { reissueToken, cancelTask } = await import('./home/server/services/report-tasks.ts')
  const orm = drizzle(db)
  assert.equal((await reissueToken(orm, 'owner', f.id, 1)).error, 'LEGACY_READ_ONLY')
  assert.equal((await cancelTask(orm, 'owner', f.id, 1)).error, 'LEGACY_READ_ONLY')
  await assert.rejects(createTask(orm, 'owner', 'codex', undefined, 'annual'))
  assert.deepEqual(await reportOverviews(db, 'other'), [])
})

test('Legacy lists all five original sources, keeps siblings separate and drops only completed or failed tasks', async (t) => {
  const f = await fixture(t, 3, 'all')
  const { sql } = f
  const codex = await f.task('codex')
  const grok = await f.task('grok')
  const claude = await f.task('claude')
  const latest = await f.task('antigravity')
  sql.prepare("UPDATE report_tasks SET status='processing',token_hash=NULL WHERE id=?").run(codex.id)
  sql.prepare("UPDATE report_tasks SET status='queued',token_hash=NULL WHERE id=?").run(claude.id)
  sql.exec(migration)
  for (const step of ['0005_report_deletion', '0006_deletion_schedule']) {
    sql.exec(readFileSync('scripts/home/drizzle/' + step + '.sql', 'utf8'))
  }
  const db = f.env.WRAPPED_DB
  const orm = drizzle(db)
  installOverviewSchema(sql)
  const sibling = await createTask(orm, 'owner', 'codex')
  const list = async () => {
    let queries = 0
    const rows = await reportOverviews({ prepare(query) {
      queries++
      return db.prepare(query)
    } }, 'owner')
    assert.equal(queries, 1)
    assert.deepEqual(rows.find(r => r.reportId === sibling.reportId)?.tasks,
      [{ agent: 'codex', taskId: sibling.taskId, status: 'awaiting_upload' }])
    return rows.find(r => r.agent === 'legacy')
  }
  const all = await list()
  assert.equal(all?.reportId, 'annual')
  assert.ok(all?.readOnly)
  assert.deepEqual(all.tasks.map(a => [a.agent, a.taskId, a.status]), [
    ['all', f.id, 'awaiting_upload'], ['antigravity', latest.id, 'awaiting_upload'],
    ['claude', claude.id, 'queued'], ['codex', codex.id, 'processing'], ['grok', grok.id, 'awaiting_upload'],
  ])
  for (const item of all.tasks) {
    assert.equal((await getTask(orm, 'owner', item.taskId))?.reportId, all.reportId)
    assert.ok(!item.canCancel && !item.recoverable && !('submissionToken' in item))
  }
  assert.equal(sql.prepare("SELECT latest_task_id FROM reports WHERE id='annual'").get()?.latest_task_id, latest.id)
  sql.prepare("UPDATE report_tasks SET status='failed',token_hash=NULL WHERE id=?").run(latest.id)
  assert.deepEqual((await list())?.tasks.map(a => a.taskId), [f.id, claude.id, codex.id, grok.id])
  assert.equal((await f.post(JSON.stringify(synthetic(5, 2, false, 1)))).status, 202)
  assert.deepEqual(await f.deliver(), ['ack'])
  const saved = await list()
  assert.equal(saved?.current?.taskId, f.id)
  assert.equal((await reportHistory(db, 'owner', 'annual'))?.versions[0]?.taskId, f.id)
  assert.deepEqual(saved?.tasks.map(a => a.taskId), [claude.id, codex.id, grok.id])
  sql.prepare("UPDATE report_tasks SET status='failed' WHERE id IN (?,?)").run(codex.id, claude.id)
  assert.deepEqual((await list())?.tasks.map(a => a.taskId), [grok.id])
  const { reissueToken } = await import('./home/server/services/report-tasks.ts')
  assert.equal((await reissueToken(orm, 'owner', grok.id, 1)).error, 'LEGACY_READ_ONLY')
  await assert.rejects(createTask(orm, 'owner', 'all'), /INVALID_AGENT/)
  await assert.rejects(createTask(orm, 'owner', 'codex', undefined, 'annual'))
  const { deleteReport } = await import('./home/report-deletion.ts')
  assert.equal((await deleteReport(db, 'owner', 'annual'))?.status, 'deleted')
  assert.equal(await list(), undefined)
  assert.equal(await getTask(orm, 'owner', grok.id), undefined)
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])
})
