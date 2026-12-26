import { forNitro } from './home/owner-request.ts'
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
  await resumeDeletions(db, Math.floor(Date.now() / 1000) + 600)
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
  const f = await fixture(t, undefined, 'all')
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
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  const remove = taskEndpoint('deleteReport')
  const event = { path: '/api/reports/' + report.reportId, context: {
    auth: ({ acceptsToken }: { acceptsToken: string }) => ({ isAuthenticated: acceptsToken === 'session_token' && !!user, userId: user }),
    cloudflare: { get request() {
      return forNitro(new Request('https://wrapped.codetoken.cloud', { method: 'DELETE', body: JSON.stringify({ confirm: confirmed }) }))
    }, env: { ...f.env, TASK_MUTATE: { limit: () => { rateChecks++; return { success: allowed } } } } },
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

test('only the selected live identity can regenerate before deletion, never across it or into a replacement', async (t) => {
  const f = await fixture(t)
  const db = f.env.WRAPPED_DB
  const orm = drizzle(db)
  await f.post(json)
  await f.deliver()
  const regenerate = (owner = 'owner', agent: 'codex' | 'claude' = 'codex') =>
    createTask(orm, owner, agent, undefined, 'annual')
  await assert.rejects(createTask(orm, 'owner', 'codex'), { name: 'Error' })
  await assert.rejects(regenerate('other'))
  await assert.rejects(regenerate('owner', 'claude'))
  const first = await regenerate()
  assert.ok(first.submissionToken)
  assert.equal(first.reportId, 'annual')
  const late = regenerate()
  assert.equal((await deleteReport(db, 'owner', 'annual'))?.status, 'deleted')
  await assert.rejects(late)
  assert.equal(await getTask(orm, 'owner', first.taskId), undefined)
  assert.equal(f.sql.prepare('SELECT count(*) n FROM reports').get()!.n, 0)
  const fresh = await Promise.all(Array.from({ length: 6 }, () => createTask(orm, 'owner', 'codex')))
  assert.equal(new Set(fresh.map(x => x.reportId)).size, 1)
  assert.equal(fresh.filter(x => x.submissionToken).length, 1)
  assert.notEqual(fresh[0]!.reportId, 'annual')
  await assert.rejects(regenerate())
  assert.equal(f.sql.prepare('SELECT count(*) n FROM report_tasks').get()!.n, 1)
})

test('persistent retries rotate past five failures, survive lease loss and eventually drain', async (t) => {
  const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
  for (let i = 0; i < 6; i++) {
    sql.prepare(`INSERT INTO reports(id,share_id,clerk_user_id,year,created_at,updated_at,deleting,delete_started,delete_due)
      VALUES (?,?,?,2026,0,0,1,90,100)`).run(String(i), String(i), String(i))
  }
  sql.exec(`CREATE TRIGGER fault BEFORE DELETE ON reports WHEN OLD.id<'5' BEGIN SELECT RAISE(ABORT,'failure'); END`)
  assert.deepEqual(await resumeDeletions(db, 100), {
    pending: 6, oldestSeconds: 10, failures: 5, consecutiveFailures: 5,
    attempts: 5, claimed: 5, completed: 0, skipped: 0, claimFailures: 0, pageFailures: 5, scheduleFailures: 0,
  })
  assert.equal((await resumeDeletions(db, 700)).pending, 5)
  assert.equal(sql.prepare("SELECT 1 FROM reports WHERE id='5'").get(), undefined)
  assert.equal((await resumeDeletions(db, 1300)).failures, 1)
  assert.equal(sql.prepare('SELECT min(delete_due) n FROM reports WHERE deleting=1').get()!.n, 1900)
  sql.exec("DROP TRIGGER fault; UPDATE reports SET delete_lease=3000,delete_due=3000 WHERE id='0'")
  await Promise.all([resumeDeletions(db, 2500), resumeDeletions(db, 2500)])
  assert.equal((await resumeDeletions(db, 2999)).pending, 1)
  assert.equal((await resumeDeletions(db, 3000)).pending, 0)
  assert.equal(sql.prepare('SELECT count(*) n FROM retired_report_ids').get()!.n, 6)
})

test('five long reports yield their next pages to waiting work without dropping the deletion fence', async (t) => {
  const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
  for (let i = 0; i < 6; i++) {
    const key = String(i)
    sql.prepare(`INSERT INTO reports(id,share_id,clerk_user_id,year,agent,created_at,updated_at)
      VALUES (?,?,?,2026,'codex',0,0)`).run(key, key, key)
    for (let j = 0; j < (i < 5 ? 33 : 1); j++) {
      sql.prepare(`INSERT INTO report_tasks(id,report_id,clerk_user_id,year,agent,status,expires_at,created_at,updated_at)
        VALUES (?,?,?,2026,'codex','expired',1,0,0)`).run(crypto.randomUUID(), key, key)
    }
    sql.prepare('UPDATE reports SET deleting=1,delete_started=10,delete_due=10 WHERE id=?').run(key)
  }
  assert.equal((await resumeDeletions(db, 20)).pending, 6)
  assert.equal(sql.prepare("SELECT count(*) n FROM report_tasks WHERE report_id='0'").get()!.n, 17)
  assert.throws(() => sql.exec("UPDATE reports SET deleting=0 WHERE id='0'"), /report deleting/)
  assert.equal((await resumeDeletions(db, 620)).pending, 5)
  assert.equal(sql.prepare("SELECT 1 FROM reports WHERE id='5'").get(), undefined)
  await resumeDeletions(db, 1220)
  assert.equal((await resumeDeletions(db, 1820)).pending, 0)
  assert.equal(sql.prepare('SELECT count(*) n FROM retired_report_ids').get()!.n, 6)
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])
})

for (const [size, blocked, failBackoff] of [[6, 5, false], [20, 15, false], [100, 95, false], [100, 95, true]] as const) {
  test(`lease failures rotate through ${size} reports, backoff unavailable=${failBackoff}`, async (t) => {
    const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
    for (let i = 0; i < size; i++) {
      const key = String(i).padStart(3, '0')
      sql.prepare(`INSERT INTO reports(id,share_id,clerk_user_id,year,created_at,updated_at,deleting,delete_started,delete_due)
        VALUES (?,?,?,2026,0,0,1,90,100)`).run(key, key, key)
    }
    sql.exec(`CREATE TRIGGER fault BEFORE UPDATE ${failBackoff ? '' : 'OF delete_lease'} ON reports
      WHEN OLD.deleting=1 AND cast(OLD.id as integer)<${blocked} BEGIN SELECT RAISE(ABORT,'lease failure'); END`)
    for (let round = 0; round < 12; round++) {
      const result = await resumeDeletions(db, 600 * (round + 1))
      assert.ok(result.attempts <= 20 && result.claimed <= 5)
      assert.ok(result.claimFailures > 0)
      assert.equal(result.pageFailures, 0)
      assert.equal(result.failures, result.claimFailures)
      assert.equal(result.scheduleFailures, failBackoff ? result.claimFailures : 0)
      assert.equal(result.oldestSeconds, 600 * (round + 1) - 90)
      if (!failBackoff) assert.ok(result.consecutiveFailures! > 0)
      if (size === 6) assert.equal(result.completed, 1)
      if (result.pending === blocked) break
    }
    assert.equal(sql.prepare('SELECT count(*) n FROM reports WHERE deleting=1').get()!.n, blocked)
    assert.equal(sql.prepare('SELECT count(*) n FROM reports WHERE deleting=1 AND cast(id as integer)>=?').get(blocked)!.n, 0)
    sql.exec('DROP TRIGGER fault')
    // Simulate a restart after the maximum retry delay. No in-memory cursor.
    for (let i = 0; i < Math.ceil(blocked / 5); i++) await resumeDeletions(db, 40000 + i * 600)
    assert.equal((await resumeDeletions(db, 60000)).pending, 0)
    assert.equal(sql.prepare('SELECT count(*) n FROM retired_report_ids').get()!.n, size)
    assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])
  })
}

test('a database outage fails a round without looping and an ambiguous claim cannot clear another lease', async (t) => {
  const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
  let requests = 0
  await assert.rejects(resumeDeletions({ prepare() { requests++; throw new Error('offline') } } as unknown as D1Database), /offline/)
  assert.equal(requests, 1)
  sql.exec("UPDATE reports SET deleting=1,delete_started=10,delete_due=10 WHERE id='annual'")
  const lost = {
    ...db,
    prepare(query: string) {
      const stmt = db.prepare(query)
      if (!query.includes('SET delete_lease=?')) return stmt
      return {
        bind(...args: unknown[]) {
          const operation = stmt.bind(...args)
          return { async first() { await operation.first(); throw new Error('lost response') } }
        },
      }
    },
  } as D1Database
  assert.equal((await resumeDeletions(lost, 100)).claimFailures, 1)
  assert.equal(sql.prepare("SELECT delete_lease FROM reports WHERE id='annual'").get()!.delete_lease, 220)
  assert.equal((await resumeDeletions(db, 219)).pending, 1)
  assert.equal((await resumeDeletions(db, 220)).pending, 0)
})
