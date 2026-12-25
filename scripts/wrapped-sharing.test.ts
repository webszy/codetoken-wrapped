import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isWrappedReportRoute } from '../app/constants/featured-report.ts'
import { toPersonalLetterData } from '../app/utils/report/letter-data.ts'
import { isShareId } from '../shared/wrapped/sharing.ts'
import { sharingFixture as setup } from './home/sharing-fixture.ts'
import { sample } from './home/synthetic-letters.ts'
import { getReportBody } from './home/server/services/report-body.ts'
import { reportHistory } from './home/server/services/report-access.ts'
import { changeSharing, publicReport, reviewLetters, sharingBody } from './home/server/services/sharing.ts'
import { deleteReport } from './home/report-deletion.ts'
import { taskEndpoint } from './home/server/services/endpoint.ts'
import { forNitro } from './home/owner-request.ts'

test('T01–06, T11, T16, T18–19: stable per-agent links, strict public projection and independent revocation', async (t) => {
  const f = await setup(t)
  const { db, owner, reportId, shareId, task, guest, share } = f
  assert.ok(isShareId(shareId))
  assert.notEqual(shareId, task.taskId)
  assert.notEqual(shareId, reportId)
  assert.ok(isWrappedReportRoute(shareId, {}))
  for (const query of [{ task: task.taskId }, { version: '1' }, { task: '' }]) assert.ok(!isWrappedReportRoute(shareId, query))
  for (const id of ['2026', 'WalterAIBuilder', 'abc', task.taskId, reportId, crypto.randomUUID()]) assert.equal(await publicReport(db, id), null)
  assert.equal(await share(true), null)
  const report = await f.save(task, 5)
  assert.equal(await guest(), null)
  assert.equal((await f.summary()).isPublic, false)
  assert.equal(await changeSharing(db, 'other', reportId, { isPublic: true }), null)
  const link = await share(true)
  assert.deepEqual(link, { isPublic: true, shareId, path: '/report/' + shareId, shareUrl: 'https://wrapped.codetoken.cloud/report/' + shareId })
  assert.deepEqual(await share(true), link)
  const data = await guest()
  assert.deepEqual(data, { report: toPersonalLetterData(report), letters: [] })
  for (const hidden of [task.taskId, reportId, owner, task.submissionToken, sample('codex').outlook, 'metadata', 'report_json', 'digest', 'taskId', 'version', 'email', 'clerkUserId']) {
    assert.ok(!JSON.stringify(data).includes(hidden))
  }
  assert.equal(await changeSharing(db, 'other', reportId, { isPublic: false }), null)
  const other = await f.create('claude')
  await f.save(other, 3)
  const second = await f.summary('claude')
  assert.notEqual(second.shareId, shareId)
  assert.equal(await publicReport(db, second.shareId), null)
  await changeSharing(db, owner, second.reportId, { isPublic: true })
  await share(false)
  assert.equal(await guest(), null)
  assert.equal((await publicReport(db, second.shareId))?.report.activeDays, 3)
  assert.equal((await reportHistory(db, owner, reportId))?.versions.length, 1)
  assert.equal(await getReportBody(db, 'other', reportId, 1, task.taskId, true), null)
  assert.deepEqual((await getReportBody(db, owner, reportId, 1, task.taskId, true))?.report, report)
  assert.deepEqual(await share(true), link)
  assert.deepEqual(await guest(), data)
})

test('T07–09, T12–14, T16: approval is scoped to one receipt, version, owner and exact text', async (t) => {
  const { create, save, task, db, reportId, shareId, owner, share, guest, sql, summary } = await setup(t)
  const first = await save(task, 3)
  const reviewed = (await reviewLetters(db, owner, reportId))!
  assert.equal(await reviewLetters(db, 'other', reportId), null)
  const { id, digest } = reviewed.letters[0]!
  const letter = { id, digest, isPublic: true, version: reviewed.version }
  const approve = () => changeSharing(db, owner, reportId, { letter })
  assert.equal(await approve(), null)
  await share(true)
  assert.deepEqual((await guest())?.letters, [])
  assert.equal(await changeSharing(db, 'other', reportId, { letter }), null)
  assert.equal(await changeSharing(db, owner, reportId, { letter: { ...letter, digest: '0'.repeat(64) } }), null)
  assert.ok(await approve())
  const message = sample('codex')
  assert.deepEqual((await guest())?.letters, [{ agent: 'codex', language: message.language, date: toPersonalLetterData(first).through,
    message: message.retrospective + '\n' + message.outlook }])
  await changeSharing(db, owner, reportId, { letter: { ...letter, isPublic: false } })
  assert.deepEqual((await guest())?.letters, [])
  await approve()
  await share(false)
  assert.equal(await guest(), null)
  await share(true)
  assert.deepEqual((await guest())?.letters, [])
  await approve()
  const failed = await create()
  assert.equal((await guest())?.report.activeDays, 3)
  await save(failed, 6, false)
  assert.equal((await guest())?.report.activeDays, 3)
  for (const status of ['processing', 'failed']) {
    sql.prepare('UPDATE report_tasks SET status=? WHERE id=?').run(status, failed.taskId)
    assert.equal((await guest())?.letters.length, 1)
    assert.equal((await guest())?.report.activeDays, 3)
  }
  await save(await create(), 8)
  assert.equal((await summary()).shareId, shareId)
  assert.equal((await guest())?.report.activeDays, 8)
  assert.equal(await approve(), null)
  assert.deepEqual((await guest())?.letters, [])
  assert.equal((await reportHistory(db, owner, reportId))?.versions.length, 2)
  assert.deepEqual((await getReportBody(db, owner, reportId, 1, task.taskId, true))?.report, first)
  const next = (await reviewLetters(db, owner, reportId))!
  const item = next.letters[0]!
  assert.ok(await changeSharing(db, owner, reportId, { letter: { ...letter, id: item.id, version: next.version } }))
  sql.prepare('UPDATE report_letters SET outlook=? WHERE id=?').run('A different thought.', item.id)
  assert.equal(sql.prepare('SELECT is_public FROM report_letters WHERE id=?').get(item.id)?.is_public, 0)
  assert.deepEqual((await guest())?.letters, [])
  await share(false)
  await save(await create(), 9)
  assert.equal(await guest(), null)
  assert.equal((await summary()).shareId, shareId)
})

test('T10: deletion denies reads before cleanup and retired Share IDs cannot return', async (t) => {
  const f = await setup(t)
  await f.save(f.task, 3)
  await f.share(true)
  f.sql.prepare("UPDATE reports SET deleting=1,current_version=NULL,status='draft',is_public=0 WHERE id=?").run(f.reportId)
  assert.equal(await f.guest(), null)
  assert.equal(await f.share(true), null)
  assert.equal(f.sql.prepare('SELECT count(*) n FROM report_letters').get()?.n, 1)
  assert.equal((await deleteReport(f.db, f.owner, f.reportId))?.status, 'deleted')
  assert.throws(() => f.sql.prepare(`INSERT INTO reports(id,agent,year,share_id,clerk_user_id,created_at,updated_at)
    VALUES (?,'codex',2026,?,?,0,0)`).run(crypto.randomUUID(), f.shareId, f.owner), /retired/)
  await f.create()
  assert.notEqual((await f.summary()).shareId, f.shareId)
  assert.equal(await f.guest(), null)
})

test('damaged bodies fail closed and can still be unshared', async (t) => {
  const f = await setup(t)
  await f.save(f.task, 3)
  await f.share(true)
  f.sql.exec("UPDATE report_submissions SET report_json='{}'")
  assert.equal(await f.guest(), null)
  assert.equal(await f.share(true), null)
  assert.ok(await f.share(false))
})

test('T04: sharing uses the existing session, Origin, body validation, write quota and database fence', async (t) => {
  const f = await setup(t)
  await f.save(f.task, 3)
  const origin = 'https://wrapped.codetoken.cloud'
  let status = 0
  let source = origin
  let allowed = true
  const helpers = {
    defineEventHandler: (fn: unknown) => fn,
    setResponseStatus: (_: unknown, n: number) => { status = n },
    setResponseHeader: () => {},
    getRouterParam: () => f.reportId,
    getRequestHeader: (_: unknown, key: string) => key === 'origin' ? source : 'application/json',
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  const handler = taskEndpoint('sharing')
  async function call(userId: string, expected: number, body: unknown = { isPublic: true }) {
    status = 200
    const path = '/api/reports/' + f.reportId + '/sharing'
    const request = forNitro(new Request(origin + path, { method: 'POST', body: JSON.stringify(body) }))
    const result = await handler({ path, context: {
      auth: () => ({ isAuthenticated: !!userId, userId }),
      cloudflare: { request, env: { ...f.env, TASK_MUTATE: { limit: () => ({ success: allowed }) } } },
    } } as unknown as Parameters<typeof handler>[0])
    assert.equal(status, expected)
    if (status !== 200) assert.equal(result.data, null)
  }
  await call('', 401)
  await call('other', 404)
  source = 'https://other.example'
  await call(f.owner, 403)
  source = origin
  allowed = false
  await call(f.owner, 429)
  allowed = true
  for (const body of [{ isPublic: 1 }, { isPublic: true, letter: {} }, { isPublic: true, shareId: f.shareId }]) {
    assert.equal(sharingBody.safeParse(body).success, false)
    await call(f.owner, 400, body)
  }
  f.sql.exec('UPDATE home_control SET writes_blocked=1')
  await call(f.owner, 503)
  assert.equal(await f.guest(), null)
  f.sql.exec('UPDATE home_control SET writes_blocked=0')
  await call(f.owner, 200)
  assert.ok(await f.guest())
})
