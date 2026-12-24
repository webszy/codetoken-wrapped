import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drizzle } from 'drizzle-orm/d1'
import { fixture } from './home/test-fixture.ts'
import { cleanDeletedReport, deleteReport, resumeDeletions } from './home/report-deletion.ts'
import { createTask, getTask } from './home/server/services/report-tasks.ts'
import { reportHistory, reportOverviews } from './home/server/services/report-access.ts'
import { getReportBody } from './home/server/services/report-body.ts'
import { collection, createLetterTask } from './home/letters/owner.ts'
import { sample } from './home/synthetic-letters.ts'
import { uploadLetter } from './home/letters/upload.ts'
import { synthetic } from './home/synthetic.ts'
import { reconcile } from './home/reconcile.ts'
import { deadQueue } from './home/recovery.ts'

const json = JSON.stringify(synthetic(1, 1, false, 1))
const submitLetter = (token: string) => new Request('https://example.org/', { method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'X-Letter-Confirmed': 'true' },
  body: JSON.stringify(sample('codex')) })

test('delete revokes the entire book across pages, survives rollback, and retires both identifiers', async (t) => {
  const f = await fixture(t)
  const { sql } = f
  const db = f.env.WRAPPED_DB
  const orm = drizzle(db)
  const other = await createTask(orm, 'owner', 'claude')
  const stranger = await createTask(orm, 'another-account', 'codex')
  sql.exec("INSERT INTO reports(id,share_id,clerk_user_id,year,agent,created_at,updated_at) VALUES ('other-year','other-share','owner',2025,'codex',0,0)")
  assert.equal(await deleteReport(db, 'another-account', 'annual'), null)
  assert.equal(await deleteReport(db, 'owner', 'other-year'), null)
  const letters: string[] = []
  const stats: string[] = []
  let last = f.id
  for (let i = 0; i < 18; i++) {
    const task = i ? await f.task('codex') : f
    last = task.id
    assert.equal((await task.post(json)).status, 202)
    stats.push(f.messages.pop()!)
    await f.deliver([stats.at(-1)!])
    const version = (await getTask(orm, 'owner', last))!.version!
    const letter = await createLetterTask(db, 'owner', 'annual', version, 'codex')
    assert.equal((await uploadLetter(submitLetter(letter.submissionToken!), f.env, letter.taskId!)).status, 202)
    letters.push(f.messages.pop()!)
    await f.deliver([letters.at(-1)!])
  }
  const pending = await f.task('codex')
  const before = (await reportOverviews(db, 'owner')).find(row => row.reportId === 'annual')!
  assert.equal(before.current?.reportVersion, 18)
  // A failure in the middle of physical deletion must roll back the entire page.
  sql.exec("CREATE TRIGGER interrupt_cleanup BEFORE DELETE ON report_intents BEGIN SELECT RAISE(ABORT,'interrupted'); END")
  await assert.rejects(deleteReport(db, 'owner', 'annual'), /interrupted/)
  assert.equal(sql.prepare('SELECT count(*) n FROM report_letters').get()!.n, 18)
  assert.equal((await reportOverviews(db, 'owner')).find(r => r.reportId === 'annual')?.deleting, true)
  assert.equal(await collection(db, 'owner', 'annual'), null)
  assert.equal(await reportHistory(db, 'owner', 'annual'), null)
  assert.equal(await getReportBody(db, 'owner', 'annual', before.current!.version, last, true), null)
  assert.equal(await getTask(orm, 'owner', pending.id), undefined)
  assert.equal((await pending.post(json)).status, 401)
  await assert.rejects(createTask(orm, 'owner', 'codex'))
  sql.exec('DROP TRIGGER interrupt_cleanup')
  assert.equal((await deleteReport(db, 'owner', 'annual'))?.status, 'deleting')
  assert.equal(sql.prepare("SELECT count(*) n FROM report_tasks WHERE report_id='annual'").get()!.n, 3)
  await resumeDeletions(db)
  assert.equal(await deleteReport(db, 'owner', 'annual'), null)
  for (const table of ['report_letters','letter_tasks','report_submissions']) {
    assert.equal(sql.prepare(`SELECT count(*) n FROM ${table} WHERE report_id='annual'`).get()!.n, 0)
  }
  assert.equal(sql.prepare('SELECT count(*) n FROM report_intents').get()!.n, 2)
  assert.equal(sql.prepare("SELECT id FROM reports WHERE share_id='share'").get(), undefined)
  const fresh = await createTask(orm, 'owner', 'codex')
  const current = (await reportOverviews(db, 'owner')).find(r => r.agent === 'codex')!
  assert.notEqual(current.reportId, 'annual')
  assert.notEqual(current.shareId, before.shareId)
  const insert = sql.prepare("INSERT INTO reports(id,share_id,clerk_user_id,year,agent,created_at,updated_at) VALUES (?,?,'nobody',2026,'codex',0,0)")
  assert.throws(() => insert.run('annual','unused-share'), /retired/)
  assert.throws(() => insert.run('unused-id',before.shareId), /retired/)
  for (const queue of [undefined, deadQueue]) assert.deepEqual(await f.deliver([stats[17]!, letters[17]!], 1, queue), ['ack','ack'])
  assert.equal((await getTask(orm, 'owner', fresh.taskId))?.version, null)
  assert.ok(await getTask(orm, 'owner', other.taskId))
  assert.ok(await getTask(orm, 'another-account', stranger.taskId))
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])
})

for (const kind of ['statistics','letter'] as const) {
  test('deletion wins between ' + kind + ' processing and the final consumer batch', async (t) => {
    const f = await fixture(t)
    const db = f.env.WRAPPED_DB
    await f.post(json)
    let message = f.messages.pop()!
    let letterToken = ''
    let letterId = ''
    if (kind === 'letter') {
      await f.deliver([message])
      const ticket = await createLetterTask(db, 'owner', 'annual', 1, 'codex')
      letterId = ticket.taskId!
      letterToken = ticket.submissionToken!
      await uploadLetter(submitLetter(letterToken), f.env, letterId)
      message = f.messages.pop()!
    }
    const batch = db.batch.bind(db)
    let interposed = false
    t.mock.method(db, 'batch', async (queries: D1PreparedStatement[]) => {
      if (!interposed) {
        interposed = true
        assert.equal((await deleteReport(db, 'owner', 'annual'))?.status, 'deleted')
      }
      return batch(queries)
    })
    await f.deliver([message])
    assert.ok(interposed)
    const fresh = await createTask(drizzle(db), 'owner', 'codex')
    assert.deepEqual(await f.deliver([message]), ['ack'])
    assert.deepEqual(await f.deliver([message], 1, deadQueue), ['ack'])
    assert.deepEqual(await reconcile(db), { reports: 0, letters: 0 })
    assert.equal((await f.post(json)).status, 401)
    if (letterToken) assert.equal((await uploadLetter(submitLetter(letterToken), f.env, letterId)).status, 401)
    assert.equal((await getTask(drizzle(db), 'owner', fresh.taskId))!.version, null)
    assert.equal(f.sql.prepare('SELECT count(*) n FROM report_letters').get()!.n, 0)
  })
}

test('concurrent Legacy deletes are scoped, repeated cleanup cannot touch a replacement', async (t) => {
  const f = await fixture(t, 5, 'all')
  const db = f.env.WRAPPED_DB
  const other = await createTask(drizzle(db), 'owner', 'codex')
  const results = await Promise.all([deleteReport(db, 'owner','annual'), deleteReport(db, 'owner','annual')])
  assert.ok(results.some(result => result?.status === 'deleted'))
  assert.equal(await cleanDeletedReport(db, 'annual'), 'deleted')
  assert.deepEqual((await reportOverviews(db, 'owner')).map(row => row.reportId), [other.reportId])
})

test('DELETE endpoint requires the owner session, same origin, write budget and explicit confirmation', async (t) => {
  const { taskEndpoint } = await import('./home/server/services/endpoint.ts')
  const f = await fixture(t)
  const report = await createTask(drizzle(f.env.WRAPPED_DB), 'endpoint-owner', 'grok')
  let status = 200
  let user = ''
  let origin = 'https://wrapped.codetoken.cloud'
  let confirmed = true
  let allowed = true
  let rateChecks = 0
  const helpers = {
    defineEventHandler: (fn: unknown) => fn, getRouterParam: () => report.reportId,
    setResponseHeader: () => {}, setResponseStatus: (_: unknown, code: number) => { status = code },
    getRequestHeader: (_: unknown, name: string) => name === 'origin' ? origin : name === 'content-type' ? 'application/json' : undefined,
    readRawBody: () => Buffer.from(JSON.stringify({ confirm: confirmed })),
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  const remove = taskEndpoint('deleteReport')
  const event = { path: '/api/reports/' + report.reportId, context: {
    auth: ({ acceptsToken }: { acceptsToken: string }) => ({ isAuthenticated: acceptsToken === 'session_token' && !!user, userId: user }),
    cloudflare: { env: { ...f.env, TASK_MUTATE: { limit: () => { rateChecks++; return { success: allowed } } } } },
  } } as unknown as Parameters<typeof remove>[0]
  async function check(code: number) { status = 200; await remove(event); assert.equal(status, code) }
  await check(401)
  user = 'different'
  await check(404)
  user = 'endpoint-owner'
  origin = 'https://example.org'
  await check(403)
  origin = 'https://wrapped.codetoken.cloud'
  allowed = false
  await check(429)
  allowed = true
  confirmed = false
  await check(400)
  assert.ok(await getTask(drizzle(f.env.WRAPPED_DB), user, report.taskId))
  confirmed = true
  await check(200)
  await check(404)
  assert.equal(rateChecks, 5)
})
