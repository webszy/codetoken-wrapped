import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drizzle } from 'drizzle-orm/d1'
import { fixture } from './home/test-fixture.ts'
import { deleteReport, resumeDeletions } from './home/report-deletion.ts'
import { cancelTask, createTask, getTask, reissueToken, ReportConflict } from './home/server/services/report-tasks.ts'
import { createLetterTask, renewLetterTask } from './home/letters/owner.ts'
import { uploadLetter } from './home/letters/upload.ts'
import { sample } from './home/synthetic-letters.ts'
import { synthetic } from './home/synthetic.ts'
import { upload } from './home/upload.ts'
import { reconcile } from './home/reconcile.ts'
import { deadQueue } from './home/recovery.ts'
import { readWriteFence } from './home/preflight.mjs'

const body = JSON.stringify(synthetic(1, 1, false, 1))

test('rollback fence rejects legacy implicit creation, active credentials and consumers until forward recovery', async (t) => {
  const f = await fixture(t)
  const { sql, env } = f
  const db = env.WRAPPED_DB
  const orm = drizzle(db)
  const other = await createTask(orm, 'other', 'codex')
  assert.equal((await f.post(body)).status, 202)
  const stats = f.messages.pop()!
  await f.deliver([stats])
  const version = (await getTask(orm, 'owner', f.id))!.version!
  const letter = await createLetterTask(db, 'owner', 'annual', version, 'codex')
  const post = () => uploadLetter(new Request('https://example.org/', {
    method: 'POST', body: JSON.stringify(sample('codex')),
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + letter.submissionToken, 'X-Letter-Confirmed': 'true' },
  }), env, letter.taskId!)
  const freeze = () => sql.exec('UPDATE home_control SET writes_blocked=1 WHERE id=1 AND writes_blocked=0')
  const thaw = () => sql.exec('UPDATE home_control SET writes_blocked=0 WHERE id=1 AND writes_blocked=1')
  const changes = () => sql.prepare('SELECT total_changes() n').get()!.n
  freeze()
  const start = changes()
  await assert.rejects(createTask(orm, 'owner', 'codex', new Date(), 'annual'), /writes blocked/)
  await assert.rejects(createLetterTask(db, 'owner', 'annual', version, 'codex'), /writes blocked/)
  await assert.rejects(renewLetterTask(db, 'owner', letter.taskId!, 1), /writes blocked/)
  assert.equal((await post()).status, 503)
  await assert.rejects(deleteReport(db, 'owner', 'annual'), /writes blocked/)
  assert.equal(f.messages.length, 0)
  assert.equal(changes(), start)
  thaw()
  assert.equal((await post()).status, 202)
  const mail = f.messages.pop()!
  await f.deliver([mail])
  assert.equal((await deleteReport(db, 'owner', 'annual'))!.status, 'deleted')
  const stale = () => createTask(orm, 'owner', 'codex', new Date(), 'annual')
  await assert.rejects(stale(), ReportConflict)
  const queued = await createTask(orm, 'queue', 'codex')
  const send = (task: typeof queued) => upload(new Request('https://example.org/', {
    method: 'POST', body, headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + task.submissionToken },
  }), env, task.taskId)
  assert.equal((await send(queued)).status, 202)
  const waiting = f.messages.pop()!
  await createTask(orm, 'cleanup', 'codex')
  sql.exec("UPDATE reports SET deleting=1,delete_started=1,delete_due=1 WHERE clerk_user_id='cleanup'")
  freeze()
  const frozen = changes()
  // The first statement of the old batch runs even for Regenerate.
  assert.throws(() => sql.exec(`INSERT INTO reports(id,share_id,clerk_user_id,year,agent,created_at,updated_at)
    VALUES ('fresh','fresh-share','owner',2026,'codex',0,0)
    ON CONFLICT(clerk_user_id,year,agent) DO NOTHING`), /writes blocked/)
  await assert.rejects(createTask(orm, 'owner', 'codex'), /writes blocked/)
  await assert.rejects(reissueToken(orm, 'other', other.taskId, 1), (e: Error) => e.cause instanceof Error && e.cause.message === 'writes blocked')
  await assert.rejects(cancelTask(orm, 'other', other.taskId, 1), (e: Error) => e.cause instanceof Error && e.cause.message === 'writes blocked')
  assert.equal((await send(other)).status, 503)
  assert.equal(f.messages.length, 0)
  assert.deepEqual(await f.deliver([waiting]), ['retry30'])
  assert.deepEqual(await f.deliver([waiting], 1, deadQueue), ['retry1800'])
  await assert.rejects(reconcile(db, Date.now() + 86400000), /writes blocked/)
  assert.deepEqual(await f.deliver([stats, mail]), ['ack', 'ack'])
  assert.equal(await getTask(orm, 'owner', f.id), undefined)
  assert.equal(await getTask(orm, 'owner', other.taskId), undefined)
  assert.equal((await getTask(orm, 'other', other.taskId))!.status, 'awaiting_upload')
  assert.equal((await resumeDeletions(db)).completed, 0)
  assert.equal(changes(), frozen)
  thaw()
  assert.deepEqual(await f.deliver([waiting, stats, mail]), ['ack', 'ack', 'ack'])
  assert.equal((await getTask(orm, 'queue', queued.taskId))!.status, 'ready')
  assert.equal((await resumeDeletions(db)).completed, 1)
  const fresh = await createTask(orm, 'owner', 'codex')
  assert.notEqual(fresh.reportId, 'annual')
  await assert.rejects(stale(), ReportConflict)
  assert.equal(sql.prepare("SELECT share_id FROM retired_report_ids WHERE report_id='annual'").get()!.share_id, 'share')
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])
})

test('direct DML on all business tables and missing control state fail closed', async (t) => {
  const f = await fixture(t)
  const { sql, env } = f
  await f.post(body)
  await f.deliver()
  const version = sql.prepare("SELECT current_version n FROM reports WHERE id='annual'").get()!.n as number
  const letter = await createLetterTask(env.WRAPPED_DB, 'owner', 'annual', version, 'codex')
  await uploadLetter(new Request('https://example.org/', {
    method: 'POST', body: JSON.stringify(sample('codex')),
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + letter.submissionToken, 'X-Letter-Confirmed': 'true' },
  }), env, letter.taskId!)
  await f.deliver([f.messages.pop()!])
  sql.exec("INSERT INTO retired_report_ids VALUES ('past','past-share'); UPDATE home_control SET writes_blocked=1")
  for (const table of ['reports', 'report_tasks', 'report_intents', 'report_submissions', 'report_letters', 'letter_tasks', 'retired_report_ids']) {
    assert.throws(() => sql.exec(`INSERT INTO ${table} SELECT * FROM ${table} LIMIT 1`), /writes blocked/)
    assert.throws(() => sql.exec(`UPDATE ${table} SET rowid=rowid`), /writes blocked/)
    assert.throws(() => sql.exec(`DELETE FROM ${table}`), /writes blocked/)
  }
  assert.throws(() => sql.exec('DELETE FROM home_control'), /control required/)
  assert.throws(() => sql.exec('REPLACE INTO home_control(id) VALUES(1)'), /control exists/)
  assert.throws(() => sql.exec('UPDATE home_control SET generation=generation+1'), /writes blocked/)
  sql.exec('DROP TRIGGER protect_home_control; DELETE FROM home_control')
  await assert.rejects(readWriteFence((query: string) => sql.prepare(query).all()), /INVALID_HOME_CONTROL/)
  assert.throws(() => sql.exec('DELETE FROM reports'), /writes blocked/)
})

test('maintenance defers whole queue and DLQ batches, skips Cron and resumes without losing a receipt', async (t) => {
  const { queued, scheduled } = await import('./home/background.ts')
  const f = await fixture(t)
  assert.equal((await f.post(body)).status, 202)
  const events: string[] = []
  const batch = (queue: string) => ({
    queue, messages: [{ body: f.messages[0], attempts: 4, ack: () => events.push('ack'), retry: () => events.push('retry') }],
    retryAll: ({ delaySeconds }: { delaySeconds: number }) => events.push('retryAll:' + delaySeconds),
  }) as unknown as Parameters<typeof queued>[0]
  const tick = () => scheduled({} as Parameters<typeof scheduled>[0], f.env)
  const main = batch('codetoken-wrapped-submissions')
  f.sql.exec("UPDATE report_tasks SET updated_at=0; UPDATE home_control SET writes_blocked=1")
  const changes = () => f.sql.prepare('SELECT total_changes() n').get()!.n
  const before = changes()
  await tick()
  await queued(main, f.env)
  await queued(batch(deadQueue), f.env)
  assert.deepEqual(events, ['retryAll:900', 'retryAll:900'])
  assert.equal(changes(), before)
  assert.equal(f.status(), 'queued')
  f.sql.exec('UPDATE home_control SET writes_blocked=0')
  await tick()
  assert.ok(f.sql.prepare('SELECT recovery_message_id FROM report_tasks').get()!.recovery_message_id)
  await queued(main, f.env)
  assert.equal(f.status(), 'ready')
  assert.equal(events.at(-1), 'ack')
  f.sql.exec('DROP TRIGGER protect_home_control; DELETE FROM home_control')
  await queued(main, f.env)
  f.sql.exec('DROP TABLE home_control')
  await queued(main, f.env)
  assert.deepEqual(events.slice(-2), ['retryAll:900', 'retryAll:900'])
})
