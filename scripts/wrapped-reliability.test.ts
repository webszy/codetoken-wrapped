import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { fixture as histories } from './collector/testing.ts'
import { collectReport } from './collector/report.ts'
import { fixture } from './home/test-fixture.ts'
import { synthetic } from './home/synthetic.ts'
import { sample } from './home/synthetic-letters.ts'
import { upload } from './home/upload.ts'
import { normalize } from './home/submission.ts'
import { uploadLetter } from './home/letters/upload.ts'
import { collection, createLetterTask, renewLetterTask } from './home/letters/owner.ts'
import { cancelTask, createTask, getTask, reissueToken } from './home/server/services/report-tasks.ts'
import { reconcile } from './home/reconcile.ts'
import { deadQueue } from './home/recovery.ts'

function ownerDB(sqlite: DatabaseSync) {
  const query = (sql: string, params: SQLInputValue[]) => {
    const stmt = sqlite.prepare(sql)
    stmt.setReturnArrays(true)
    return { rows: stmt.all(...params) }
  }
  return drizzle(async (sql, params) => query(sql, params), async (batch) => {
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
  }) as unknown as Parameters<typeof createTask>[0]
}

const stats = synthetic(1, 2, false, 30)
const body = JSON.stringify(stats)
const changed = JSON.stringify({ ...stats, metadata: { ...stats.metadata, generatedAt: '2027-01-01T00:00:01.000Z' } })
const letter = sample('codex')
const revised = { ...letter, outlook: '愿你在2027年继续享受创作的快乐。' }
type Ticket = { submissionToken?: string, taskId?: string }

async function setup(t: TestContext) {
  const f = await fixture(t)
  const db = ownerDB(f.sql)
  const d1 = f.env.WRAPPED_DB
  const letters = () => collection(d1, 'owner', 'annual')
  function send(ticket: Ticket, input: string | typeof letter) {
    const request = new Request('https://example.org/', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ticket.submissionToken,
        'X-Letter-Confirmed': 'true' },
      body: typeof input === 'string' ? input : JSON.stringify(input),
    })
    return (typeof input === 'string' ? upload : uploadLetter)(request, f.env, ticket.taskId!)
  }
  const slot = async () => {
    assert.equal((await f.post(body)).status, 202)
    assert.deepEqual(await f.deliver(), ['ack'])
    f.messages.length = 0
    const ticket = await createLetterTask(d1, 'owner', 'annual', 1, 'codex')
    assert.ok(ticket.taskId)
    return ticket
  }
  function loseConfirmation() {
    const original = f.queue.send
    f.queue.send = async (message) => {
      await original(message)
      throw new Error('confirmation lost')
    }
    return () => { f.queue.send = original }
  }
  return { ...f, db, d1, letters, send, slot, loseConfirmation }
}

for (const viaDLQ of [true, false]) {
  test('R1 D1 outage through final delivery and DLQ, recover via ' + (viaDLQ ? 'DLQ retry' : 'owner'), async (t) => {
    const f = await setup(t)
    const ticket = await f.slot()
    const id = ticket.taskId!
    const next = await f.task('codex')
    assert.equal((await next.post(changed)).status, 202)
    assert.equal((await f.send(ticket, letter)).status, 202)
    assert.equal((await cancelTask(f.db, 'owner', next.id, 1)).error, 'TASK_CONFLICT')
    assert.equal((await renewLetterTask(f.d1, 'owner', id, 1, 'replace')).error, 'TASK_CONFLICT')
    // Roll back both persistence transactions after processing has started.
    f.sql.exec(`CREATE TRIGGER fail_report BEFORE UPDATE OF current_version ON reports
      BEGIN SELECT RAISE(ABORT,'offline'); END;
      CREATE TRIGGER fail_letter BEFORE UPDATE ON letter_tasks WHEN NEW.status='received'
      BEGIN SELECT RAISE(ABORT,'offline'); END;`)
    assert.deepEqual(await f.deliver(), ['retry30', 'retry30'])
    assert.equal(next.status(), 'processing')
    assert.equal((await f.letters())?.slots[0]?.status, 'processing')
    f.sql.exec('DROP TRIGGER fail_report; DROP TRIGGER fail_letter')
    const offline = () => { throw new Error('offline') }
    f.env.WRAPPED_DB = { prepare: offline, batch: offline } as unknown as typeof f.d1
    for (const attempt of [2, 3, 4]) assert.deepEqual(await f.deliver(f.messages, attempt), ['retry30', 'retry30'])
    assert.deepEqual(await f.deliver(f.messages, 1, deadQueue), ['retry1800', 'retry1800'])
    f.env.WRAPPED_DB = f.d1
    assert.deepEqual(await reconcile(f.d1), { reports: 0, letters: 0 })
    assert.equal((await f.letters())?.version, 1)
    if (viaDLQ) {
      assert.deepEqual(await f.deliver(f.messages, 2, deadQueue), ['ack', 'ack'])
      assert.equal(next.status(), 'failed')
      assert.equal((await f.letters())?.slots[0]?.status, 'failed')
      assert.equal((await createTask(f.db, 'owner', 'codex', undefined, 'annual')).reused, false)
      assert.equal((await renewLetterTask(f.d1, 'owner', id, 1)).tokenVersion, 2)
    }
    else {
      f.sql.exec('UPDATE report_tasks SET updated_at=unixepoch()-901; UPDATE letter_tasks SET updated_at=unixepoch()-901')
      assert.equal((await getTask(f.db, 'owner', next.id))?.recoverable, true)
      assert.equal((await f.letters())?.slots[0]?.canReplace, true)
      assert.deepEqual(await reconcile(f.d1), { reports: 1, letters: 1 })
      assert.deepEqual(await reconcile(f.d1), { reports: 0, letters: 0 })
      assert.equal(next.status(), 'processing')
      assert.equal((await cancelTask(f.db, 'other', next.id, 1)).error, 'NOT_FOUND')
      assert.equal((await renewLetterTask(f.d1, 'other', id, 1, 'replace')).error, 'NOT_FOUND')
      assert.equal((await cancelTask(f.db, 'owner', next.id, 1)).cancelled, true)
      const replacement = await renewLetterTask(f.d1, 'owner', id, 1, 'replace')
      const old = f.messages.splice(0)
      assert.equal((await f.send(replacement, revised)).status, 202)
      assert.deepEqual(await f.deliver(old, 1, deadQueue), ['ack', 'ack'])
      assert.deepEqual(await f.deliver(old), ['ack', 'ack'])
      assert.deepEqual(await f.deliver(), ['ack'])
      assert.equal((await f.letters())?.slots[0]?.letter?.outlook, revised.outlook)
      assert.equal(next.status(), 'expired')
    }
    assert.equal((await f.letters())?.version, 1)
  })
}

test('R1 queued timeout is not proof of loss, late success survives duplicate DLQ and cancellation', async (t) => {
  const f = await setup(t)
  await f.post(body)
  f.sql.exec('UPDATE report_tasks SET updated_at=0')
  assert.deepEqual(await reconcile(f.d1), { reports: 1, letters: 0 })
  assert.equal(f.status(), 'queued')
  assert.deepEqual(await Promise.all([f.deliver(), f.deliver()]), [['ack'], ['ack']])
  assert.deepEqual(await f.deliver(f.messages, 1, deadQueue), ['ack'])
  assert.equal((await cancelTask(f.db, 'owner', f.id, 1)).error, 'TASK_CONFLICT')
  assert.equal(f.status(), 'ready')
})

test('R2 explicit retirement after failed dispatch admits regenerated JSON under a new intent', async (t) => {
  const f = await setup(t)
  const original = f.queue.send
  f.queue.send = async () => { throw new Error('offline') }
  assert.equal((await f.post(body)).status, 503)
  f.queue.send = original
  f.sql.exec('UPDATE report_submissions SET dispatch_until=0; UPDATE report_tasks SET expires_at=1')
  assert.equal((await reissueToken(f.db, 'other', f.id, 1)).error, 'NOT_FOUND')
  const renewed = await reissueToken(f.db, 'owner', f.id, 1)
  assert.equal((await f.send(renewed, changed)).status, 409)
  assert.equal((await cancelTask(f.db, 'owner', f.id, 1)).error, 'TASK_CONFLICT')
  assert.equal((await cancelTask(f.db, 'owner', f.id, 2)).cancelled, true)
  const next = await createTask(f.db, 'owner', 'codex', undefined, 'annual')
  assert.notEqual(next.taskId, f.id)
  assert.equal((await f.send(renewed, body)).status, 401)
  assert.equal((await f.send(next, changed)).status, 202)
  assert.deepEqual(await f.deliver(), ['ack'])
  assert.equal((await getTask(f.db, 'owner', next.taskId))?.isCurrent, true)
})

test('R2 letter rotation preserves the digest, explicit replacement fences late deliveries', async (t) => {
  const f = await setup(t)
  const ticket = await f.slot()
  const restore = f.loseConfirmation()
  assert.equal((await f.send(ticket, letter)).status, 503)
  restore()
  f.sql.exec('UPDATE letter_tasks SET dispatch_until=0')
  const rotate = await renewLetterTask(f.d1, 'owner', ticket.taskId!, 1)
  assert.equal((await f.send(rotate, revised)).status, 409)
  const fresh = await renewLetterTask(f.d1, 'owner', ticket.taskId!, 2, 'replace')
  assert.equal((await f.send(rotate, letter)).status, 401)
  assert.equal((await f.send(fresh, revised)).status, 202)
  assert.deepEqual(await f.deliver(), ['ack', 'ack'])
  assert.deepEqual(await f.deliver(f.messages, 1, deadQueue), ['ack', 'ack'])
  assert.equal((await f.letters())?.received, 1)
  assert.equal((await f.letters())?.slots[0]?.letter?.outlook, revised.outlook)
  assert.equal((await renewLetterTask(f.d1, 'owner', ticket.taskId!, 3, 'replace')).error, 'TASK_CONFLICT')
})

test('R3 lost confirmation, concurrent renewals, old consumer and current-only receipt', async (t) => {
  const f = await setup(t)
  f.loseConfirmation()
  assert.equal((await f.post(body)).status, 503)
  f.sql.exec('UPDATE report_submissions SET dispatch_until=0')
  const renew = () => reissueToken(f.db, 'owner', f.id, 1)
  const pair = await Promise.all([renew(), renew()])
  assert.equal(pair.filter(r => r.error === 'TASK_CONFLICT').length, 1)
  const current = pair.find(r => r.submissionToken)!
  assert.equal((await f.post(body)).status, 401)
  assert.deepEqual(await f.deliver(), ['ack'])
  assert.equal((await f.post(body)).status, 401)
  const receipt = await f.send(current, body)
  assert.equal(receipt.status, 202)
  assert.deepEqual(await receipt.json(), { success: true, data: { taskId: f.id, status: 'ready' } })
  assert.equal((await f.send(current, changed)).status, 409)
  assert.equal((await getTask(f.db, 'owner', f.id))?.intentOrder, 1)
  f.sql.exec('UPDATE report_tasks SET expires_at=1')
  assert.equal((await f.send(current, body)).status, 401)
})

test('R3 concurrent upload and renewal racing consumer have one active generation', async (t) => {
  const f = await setup(t)
  f.loseConfirmation()
  const attempts = await Promise.all([f.post(body), f.post(body)])
  assert.deepEqual(attempts.map(r => r.status).sort(), [409, 503])
  assert.equal(f.messages.length, 1)
  f.sql.exec('UPDATE report_submissions SET dispatch_until=0')
  const [renewal, events] = await Promise.all([reissueToken(f.db, 'owner', f.id, 1), f.deliver()])
  assert.deepEqual(events, ['ack'])
  if (renewal.submissionToken) {
    assert.equal((await f.post(body)).status, 401)
    assert.equal((await f.send(renewal, body)).status, 202)
  }
  else {
    assert.equal(renewal.error, 'TASK_CONFLICT')
    assert.equal((await f.post(body)).status, 202)
  }
  assert.equal(f.status(), 'ready')
})

test('R4 no-data diagnostics rejected before reservation and on legacy consumption, preserving letters', async (t) => {
  const f = await setup(t)
  const ticket = await f.slot()
  await f.send(ticket, letter)
  assert.deepEqual(await f.deliver(), ['ack'])
  f.messages.length = 0
  const h = await histories(t)
  const empty = await collectReport('codex', h.options)
  const result = await normalize(empty, { year: 2026, agent: 'codex' })
  assert.equal(result.error, 'NO_USABLE_DATA')
  const next = await f.task('codex')
  const res = await next.post(JSON.stringify(empty))
  assert.equal(res.status, 422)
  assert.equal((await res.json()).code, 'NO_USABLE_DATA')
  assert.equal((await getTask(f.db, 'owner', next.id))?.version, null)
  assert.equal(f.messages.length, 0)
  const messageId = crypto.randomUUID()
  f.sql.prepare(`INSERT INTO report_submissions(task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until)
    SELECT id,?,?,token_hash,123,0 FROM report_tasks WHERE id=?`).run(messageId, result.digest!, next.id)
  const legacy = { taskId: next.id, messageId, digest: result.digest, submittedAt: 123, report: empty }
  assert.deepEqual(await f.deliver([JSON.stringify(legacy)]), ['ack'])
  assert.equal(next.status(), 'failed')
  assert.equal((await f.letters())?.received, 1)
  assert.equal((await f.letters())?.version, 1)
})

test('R4 accept re-collection, measured zero, session-only and partial coverage', async (t) => {
  const f = await setup(t)
  const h = await histories(t)
  assert.equal((await f.post(JSON.stringify(await collectReport('codex', h.options)))).status, 422)
  await h.threads('.codex/state_1.sqlite', ['zero', 0])
  const zero = await collectReport('codex', h.options)
  assert.equal(zero.summary.tokens.totalTokens, 0)
  assert.equal((await f.post(JSON.stringify(zero))).status, 202)
  assert.deepEqual(await f.deliver(), ['ack'])
  const unknown = await histories(t)
  await unknown.threads('.codex/state_1.sqlite', ['session', null])
  const sessions = await collectReport('codex', unknown.options)
  assert.equal(sessions.summary.sessions, 1)
  assert.equal(sessions.summary.tokens.totalTokens, null)
  for (const data of [sessions, synthetic(1, 2, true, 30)]) {
    const next = await f.task('codex')
    assert.equal((await next.post(JSON.stringify(data))).status, 202)
    assert.deepEqual(await f.deliver(f.messages.slice(-1)), ['ack'])
    assert.equal(next.status(), 'ready')
  }
})

test('R5 older intent submits and completes last, higher version cannot displace newer intent', async (t) => {
  // The old producer admitted two sources on one report. Both original
  // credentials can still submit and complete after the report is archived.
  const f = await fixture(t, 3)
  const recent = await f.task('all')
  f.sql.exec(readFileSync('scripts/home/drizzle/0004_single_agent_reports.sql', 'utf8'))
  f.sql.exec(readFileSync('scripts/home/drizzle/0005_report_deletion.sql', 'utf8'))
  f.sql.exec(readFileSync('scripts/home/drizzle/0006_deletion_schedule.sql', 'utf8'))
  assert.equal((await recent.post(JSON.stringify(synthetic(5, 2, false, 30)))).status, 202)
  assert.equal((await f.post(body)).status, 202)
  assert.deepEqual(await f.deliver(), ['ack', 'ack'])
  const db = ownerDB(f.sql)
  const older = await getTask(db, 'owner', f.id)
  const newer = await getTask(db, 'owner', recent.id)
  assert.deepEqual([older?.intentOrder, older?.version, older?.isCurrent, older?.status], [1, 2, false, 'ready'])
  assert.deepEqual([newer?.intentOrder, newer?.version, newer?.isCurrent], [2, 1, true])
  assert.equal(f.sql.prepare('SELECT share_id FROM reports').get()?.share_id, 'share')
  assert.deepEqual(f.sql.prepare('PRAGMA foreign_key_check').all(), [])
})

test('0003 preserves legacy ready data, same-second order, rotated reservations and untyped messages', async (t) => {
  const f = await fixture(t, 2)
  const next = await f.task('all')
  const report = synthetic(5, 2, false, 30)
  const result = await normalize(report, { year: 2026, agent: 'all' })
  const messageId = crypto.randomUUID()
  f.sql.prepare(`INSERT INTO report_submissions(version,task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until,report_json)
    SELECT 8,id,'previous',token_hash,token_hash,1,1,? FROM report_tasks WHERE id=?`).run(body, f.id)
  f.sql.exec(`UPDATE reports SET status='ready',current_version=8;
    UPDATE report_tasks SET status='ready',token_hash=NULL WHERE agent='codex';
    INSERT INTO letter_tasks(id,report_id,year,version,agent,clerk_user_id,status,token_hash,expires_at,
      message_id,digest,submitted_at,dispatch_until,created_at,updated_at)
      SELECT 'letter','annual',2026,8,'codex','owner','received',receipt_hash,10,'legacy',digest,1,1,0,0 FROM report_submissions;
    INSERT INTO report_letters VALUES ('original','letter','annual',2026,8,'codex','Past.','Future.','en','received',0,0);
    UPDATE report_tasks SET token_version=2 WHERE agent='all'`)
  f.sql.prepare(`INSERT INTO report_submissions(task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until)
    SELECT id,?,?,hex(zeroblob(32)),123,0 FROM report_tasks WHERE id=?`).run(messageId, result.digest!, next.id)
  f.sql.exec(readFileSync('scripts/home/drizzle/0003_reliability.sql', 'utf8'))
  f.sql.exec(readFileSync('scripts/home/drizzle/0004_single_agent_reports.sql', 'utf8'))
  f.sql.exec(readFileSync('scripts/home/drizzle/0005_report_deletion.sql', 'utf8'))
  f.sql.exec(readFileSync('scripts/home/drizzle/0006_deletion_schedule.sql', 'utf8'))
  const db = ownerDB(f.sql)
  const prior = await getTask(db, 'owner', f.id)
  assert.deepEqual([prior?.version, prior?.intentOrder, prior?.isCurrent], [8, 1, true])
  assert.equal((await collection(f.env.WRAPPED_DB, 'owner', 'annual'))?.received, 1)
  assert.deepEqual(await f.deliver([JSON.stringify({
    taskId: next.id, messageId, digest: result.digest, submittedAt: 123, report,
  })]), ['ack'])
  assert.equal((await next.post(JSON.stringify(report))).status, 202)
  assert.equal((await getTask(db, 'owner', next.id))?.isCurrent, true)
  assert.equal(f.sql.prepare('SELECT report_json FROM report_submissions WHERE version=8').get()?.report_json, body)
  assert.equal(f.sql.prepare('SELECT version FROM report_letters').get()?.version, 8)
  assert.equal(f.sql.prepare('SELECT share_id FROM reports').get()?.share_id, 'share')
  assert.deepEqual(f.sql.prepare('PRAGMA foreign_key_check').all(), [])
})
