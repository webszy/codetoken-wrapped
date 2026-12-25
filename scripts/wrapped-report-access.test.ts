import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { drizzle } from 'drizzle-orm/d1'
import { effectScope, ref } from 'vue'
import { useEnvelopeTask } from '../app/composables/useEnvelopeTask.ts'
import { usePromptTask } from '../app/composables/usePromptTask.ts'
import { useReportAccess, privateReportPath } from '../app/composables/useReportAccess.ts'
import { useReportLetters } from '../app/composables/useReportLetters.ts'
import { collection, createLetterTask } from './home/letters/owner.ts'
import { uploadLetter } from './home/letters/upload.ts'
import { taskEndpoint } from './home/server/services/endpoint.ts'
import { getReportBody } from './home/server/services/report-body.ts'
import { reportHistory, reportOverviews } from './home/server/services/report-access.ts'
import { cancelTask, createTask, getTask, reissueToken } from './home/server/services/report-tasks.ts'
import { synthetic } from './home/synthetic.ts'
import { sample } from './home/synthetic-letters.ts'
import { fixture } from './home/test-fixture.ts'
import { upload } from './home/upload.ts'

async function setup(t: TestContext) {
  const f = await fixture(t)
  const owner = 'library-owner'
  const db = f.env.WRAPPED_DB
  const orm = drizzle(db)
  const create = (agent: 'all' | 'claude' | 'codex' = 'codex', now?: Date) => createTask(orm, owner, agent, now,
    f.sql.prepare('SELECT id FROM reports WHERE clerk_user_id=? AND agent=?').get(owner, agent)?.id as string | undefined)
  const summary = async (agent: 'legacy' | 'codex' | 'claude' = 'codex') =>
    (await reportOverviews(db, owner)).find(r => r.agent === agent) ?? null
  const changes = () => f.sql.prepare('SELECT total_changes() AS n').get()!.n
  async function save(task: Awaited<ReturnType<typeof create>>, days: number) {
    const sources = task.agent === 'claude' ? ['claude_messages' as const] : task.agent === 'all' ? 5 : 1
    const report = synthetic(sources, 2, false, days)
    const response = await upload(new Request('https://example.org/', {
      method: 'POST', body: JSON.stringify(report),
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + task.submissionToken },
    }), f.env, task.taskId)
    assert.equal(response.status, 202)
    const message = f.messages.pop()!
    return { report, deliver: () => f.deliver([message]) }
  }
  async function writeLetter(reportId: string, version: number, text: string) {
    const task = await createLetterTask(db, owner, reportId, version, 'codex')
    const result = await uploadLetter(new Request('https://example.org/', {
      method: 'POST', headers: {
        'Content-Type': 'application/json', 'Authorization': 'Bearer ' + task.submissionToken, 'X-Letter-Confirmed': 'true',
      },
      body: JSON.stringify({ ...sample('codex'), outlook: text }),
    }), f.env, task.taskId!)
    assert.equal(result.status, 202)
    await f.deliver([f.messages.pop()!])
  }
  return { ...f, owner, db, orm, create, summary, changes, save, writeLetter }
}

test('overview follows the server pointer through late uploads, failure and regeneration without changing identity', async (t) => {
  const { create, summary, save, db, owner, changes, sql } = await setup(t)
  const before = changes()
  assert.equal(await summary(), null)
  assert.equal(changes(), before)
  const older = await create()
  const first = (await summary())!
  assert.equal(first.current, null)
  assert.equal(first.tasks[0]?.taskId, older.taskId)
  assert.equal(first.path, '/report/' + first.shareId)
  const newer = await create('claude')
  const again = await create('claude')
  assert.equal(again.taskId, newer.taskId)
  assert.notEqual(newer.reportId, older.reportId)
  assert.notEqual((await summary('claude'))!.shareId, first.shareId)
  assert.deepEqual((await summary())!.tasks.map(t => t.taskId), [older.taskId])
  const early = await save(newer, 3)
  const late = await save(older, 4)
  assert.equal((await reportHistory(db, owner, first.reportId))!.versions.length, 0)
  await early.deliver()
  assert.equal((await summary())!.tasks[0]?.status, 'queued')
  await late.deliver()
  const published = (await summary())!
  assert.deepEqual(published.current, { taskId: older.taskId, version: 2, reportVersion: 1 })
  assert.deepEqual((await summary('claude'))!.current, { taskId: newer.taskId, version: 1, reportVersion: 1 })
  const history = (await reportHistory(db, owner, first.reportId))!
  assert.deepEqual(history.versions.map(v => [v.version, v.agent, v.isCurrent]), [[2, 'codex', true]])
  assert.equal(history.versions[0]?.totalTokens, late.report.summary.tokens.totalTokens)
  const retry = await create()
  const failed = await save(retry, 5)
  assert.equal((await summary())!.current!.version, 2)
  sql.prepare("UPDATE report_tasks SET status='failed' WHERE id=?").run(retry.taskId)
  const pending = (await summary())!
  assert.equal(pending.tasks[0]?.status, 'failed')
  assert.equal(pending.current!.version, 2)
  assert.equal((await reportHistory(db, owner, first.reportId))!.versions.length, 1)
  const last = await create()
  await (await save(last, 6)).deliver()
  await failed.deliver()
  const final = (await summary())!
  assert.equal(final.current!.taskId, last.taskId)
  assert.equal(final.current!.version, 4)
  assert.equal(final.current!.reportVersion, 3)
  for (const state of [published, pending, final]) {
    assert.equal(state.reportId, first.reportId)
    assert.equal(state.shareId, first.shareId)
    assert.equal(state.path, first.path)
  }
  assert.equal(sql.prepare('SELECT is_public FROM reports WHERE id=?').get(first.reportId)!.is_public, 0)
})

test('saved statistics and private letters stay bound to one owner, report, version and task', async (t) => {
  const { create, summary, save, owner, db, changes, writeLetter } = await setup(t)
  const first = await create()
  const id = first.reportId
  const v1 = await save(first, 3)
  await v1.deliver()
  const path = (await summary())!.path
  await writeLetter(id, 1, '愿下一年有更多灵感。')
  const second = await create()
  const v2 = await save(second, 8)
  await v2.deliver()
  assert.equal((await collection(db, owner, id))!.received, 0)
  assert.equal((await createLetterTask(db, owner, id, 1, 'claude')).error, 'VERSION_CONFLICT')
  await writeLetter(id, 2, '愿你明年继续创造。')
  const before = changes()
  const one = { version: 1, taskId: first.taskId }
  const two = { version: 2, taskId: second.taskId }
  assert.equal((await collection(db, owner, id, one))!.slots[0]!.letter!.outlook, '愿下一年有更多灵感。')
  assert.equal((await collection(db, owner, id, one))!.isCurrent, false)
  assert.equal((await collection(db, owner, id, two))!.slots[0]!.letter!.outlook, '愿你明年继续创造。')
  assert.equal((await collection(db, owner, id, two))!.isCurrent, true)
  assert.equal(await collection(db, 'other', id, one), null)
  assert.equal(await collection(db, owner, id, { ...one, taskId: second.taskId }), null)
  assert.equal(await getReportBody(db, owner, id, 1, first.taskId), null)
  assert.deepEqual((await getReportBody(db, owner, id, 1, first.taskId, true))?.report, v1.report)
  assert.deepEqual((await getReportBody(db, owner, id, 2, second.taskId, true))?.report, v2.report)
  assert.equal(await getReportBody(db, 'other', id, 1, first.taskId, true), null)
  assert.equal(await getReportBody(db, owner, id, 1, second.taskId, true), null)
  assert.equal(await reportHistory(db, 'other', id), null)
  assert.deepEqual(await reportOverviews(db, 'other'), [])
  const history = (await reportHistory(db, owner, id))!
  assert.deepEqual(history.versions.map(v => v.received), [1, 1])
  assert.equal((await summary())!.path, path)
  assert.doesNotMatch(JSON.stringify(history), /report_json|submissionToken|retrospective|digest|receipt|hourly/)
  assert.equal(changes(), before)
})

test('keyset pages are bounded and new submissions cannot shift the next cursor', async (t) => {
  const { create, save, db, owner, summary } = await setup(t)
  for (let i = 0; i < 12; i++) await (await save(await create(), i + 1)).deliver()
  const id = (await summary())!.reportId
  const first = (await reportHistory(db, owner, id))!
  assert.equal(first.versions.length, 10)
  assert.equal(first.next, 3)
  await (await save(await create(), 20)).deliver()
  const second = (await reportHistory(db, owner, id, first.next!))!
  assert.deepEqual(second.versions.map(v => v.version), [2, 1])
  assert.equal(second.next, null)
  assert.equal((await reportHistory(db, owner, id, 1))!.versions.length, 0)
})

test('expired credentials remain explicitly renewable and cancellation retires only the selected attempt', async (t) => {
  const { create, summary, orm, owner } = await setup(t)
  const old = await create('codex', new Date(Date.now() - 31 * 60000))
  const pending = await create('claude')
  assert.equal((await summary())!.tasks.find(item => item.agent === 'codex')?.status, 'expired')
  const renewed = await reissueToken(orm, owner, old.taskId, 1)
  assert.equal(renewed.tokenVersion, 2)
  assert.equal((await cancelTask(orm, owner, old.taskId, 1)).error, 'TASK_CONFLICT')
  assert.ok((await cancelTask(orm, owner, old.taskId, 2)).cancelled)
  assert.deepEqual((await summary())!.tasks, [])
  assert.deepEqual((await summary('claude'))!.tasks.map(item => item.taskId), [pending.taskId])
  assert.equal((await getTask(orm, owner, pending.taskId))!.tokenVersion, 1)
})

test('owner endpoints require session authentication, valid cursors and private reads', async (t) => {
  const f = await setup(t)
  const task = await f.create()
  await (await f.save(task, 2)).deliver()
  let status = 200
  const headers = new Headers()
  const inputs = new Headers()
  const helpers = {
    defineEventHandler: (handler: unknown) => handler,
    getRouterParam: () => task.reportId,
    getRequestHeader: (_: unknown, key: string) => inputs.get(key) ?? undefined,
    setResponseHeader: (_: unknown, name: string, value: string) => headers.set(name, value),
    setResponseStatus: (_: unknown, value: number) => { status = value },
  }
  Object.assign(globalThis, helpers)
  t.after(() => {
    for (const name of Object.keys(helpers)) Reflect.deleteProperty(globalThis, name)
  })
  async function read(action: 'overview' | 'history' | 'letters', owner: string, expected: number, limited = false) {
    status = 200
    headers.delete('cache-control')
    const handler = taskEndpoint(action)
    const result = await handler({
      path: '/api/reports/' + (action === 'overview' ? action : task.reportId + '/' + (action === 'history' ? 'versions' : action)),
      context: {
        auth: ({ acceptsToken }: { acceptsToken: string }) => ({
          isAuthenticated: !!owner && acceptsToken === 'session_token', userId: owner,
        }),
        cloudflare: { env: { ...f.env, TASK_READ: limited ? { limit: () => ({ success: false }) } : f.limiter } },
      },
    } as Parameters<typeof handler>[0])
    assert.equal(headers.get('cache-control'), 'private, no-store')
    assert.equal(status, expected)
    if (expected !== 200) assert.equal(result.data, null)
    return result.data
  }
  const before = f.changes()
  await read('overview', '', 401)
  assert.equal(await read('overview', 'other', 200), null)
  assert.deepEqual(await read('overview', f.owner, 200), await f.summary())
  await read('history', f.owner, 429, true)
  await read('history', 'other', 404)
  await read('history', f.owner, 200)
  for (const invalid of ['0', '01', '-1', '1e2', '9007199254740992']) {
    inputs.set('x-before-version', invalid)
    await read('history', f.owner, 400)
  }
  inputs.delete('x-before-version')
  inputs.set('x-report-version', '1')
  await read('letters', f.owner, 404)
  inputs.set('x-report-task', task.taskId)
  await read('letters', 'other', 404)
  await read('letters', f.owner, 200)
  assert.equal(f.changes(), before)
  await f.create('claude')
  await read('overview', f.owner, 409)
  inputs.set('x-report-view', 'list')
  assert.deepEqual(await read('overview', f.owner, 200), await reportOverviews(f.db, f.owner))
})

test('dialog loads on demand, pages by cursor and discards stale reads across sessions', async (t) => {
  const f = await setup(t)
  const scope = effectScope()
  t.after(() => scope.stop())
  const session = ref<string | null>(null)
  const open = ref(false)
  const calls: string[] = []
  let hold = false
  const pending = Promise.withResolvers<undefined>()
  const task = await f.create()
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push(init.method + ' ' + url)
    const cursor = new Headers(init.headers).get('X-Before-Version')
    const data = url === '/api/reports/overview'
      ? await reportOverviews(f.db, session.value!)
      : await reportHistory(f.db, session.value!, task.reportId, cursor ? Number(cursor) : undefined)
    if (hold) await pending.promise
    return Response.json({ success: true, data })
  })
  const ui = scope.run(() => useReportAccess(session, open))!
  session.value = 'other'
  await flush()
  assert.equal(calls.length, 0)
  open.value = true
  await flush()
  assert.equal(ui.state.value, 'ready')
  assert.deepEqual(ui.reports.value, [])
  session.value = f.owner
  assert.equal(open.value, false)
  await (await f.save(task, 4)).deliver()
  open.value = true
  await flush()
  const current = ui.reports.value[0]!.current!
  assert.equal(privateReportPath(current), '/report/2026?task=' + task.taskId + '&version=1')
  assert.equal(ui.history.value, undefined)
  await ui.load(task.reportId)
  assert.equal(ui.history.value!.versions[0]?.version, 1)
  // The fixture has four active days in a complete, year-long collection window.
  assert.equal(ui.history.value!.versions[0]?.coverageLabel, 'Complete')
  await ui.load(task.reportId, 1)
  assert.equal(ui.history.value!.versions.length, 0)
  hold = true
  const loading = ui.load()
  session.value = null
  assert.equal(ui.history.value, undefined)
  assert.deepEqual(ui.reports.value, [])
  session.value = 'other'
  hold = false
  open.value = true
  pending.resolve(undefined)
  await loading
  await flush()
  assert.deepEqual(ui.reports.value, [])
  assert.equal(ui.state.value, 'ready')
  assert.equal(calls.length, 6)
  assert.ok(calls.every(call => call.startsWith('GET /api/reports/')))
})

test('restoring an expired task reads until an explicit, single-flight reissue', async (t) => {
  const f = await setup(t)
  const task = await f.create('codex', new Date(Date.now() - 31 * 60000))
  const session = ref<string | null>(f.owner)
  const scope = effectScope()
  t.after(() => scope.stop())
  const ui = scope.run(() => usePromptTask(ref('codex'), session))!
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push(init.method + ' ' + url)
    const data = init.body
      ? await reissueToken(f.orm, f.owner, task.taskId, JSON.parse(String(init.body)).tokenVersion)
      : await getTask(f.orm, f.owner, task.taskId)
    return Response.json({ success: true, data })
  })
  await ui.restore(task.taskId)
  const path = '/api/report-tasks/' + task.taskId
  assert.deepEqual(calls, ['GET ' + path])
  assert.equal(ui.decision.value?.action, 'reissue')
  assert.equal(ui.decision.value?.canCancel, true)
  await Promise.all([ui.prepare('reissue'), ui.prepare('reissue')])
  assert.deepEqual(calls, ['GET ' + path, 'POST ' + path + '/reissue'])
  assert.ok(ui.text.value)
  session.value = null
  assert.equal(ui.text.value, '')
  assert.equal(ui.taskId(), undefined)
  assert.equal((await getTask(f.orm, f.owner, task.taskId))!.tokenVersion, 2)
})

test('a new current report cannot replace a running book and archived books never issue letters', async (t) => {
  const f = await setup(t)
  const first = await f.create()
  await (await f.save(first, 4)).deliver()
  const scope = effectScope()
  t.after(() => scope.stop())
  const visible = ref(true)
  const session = ref<string | null>(f.owner)
  const id = ref(first.taskId)
  let locks = 0
  let writes = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (init.method !== 'GET') writes++
    const headers = new Headers(init.headers)
    const data = url.endsWith('/letters')
      ? await collection(f.db, f.owner, first.reportId, {
          version: Number(headers.get('X-Report-Version')), taskId: headers.get('X-Report-Task')!,
        })
      : await getTask(f.orm, f.owner, first.taskId)
    return Response.json({ success: true, data })
  })
  const gate = scope.run(() => useEnvelopeTask(id, session, visible, () => { locks++ }))!
  await flush()
  let plays = 0
  await gate.tryOpen(() => plays++)
  const key = gate.confirmed.value!
  assert.equal(plays, 1)
  assert.equal(gate.readOnly.value, false)
  const replay = scope.run(() => useEnvelopeTask(id, session, visible, () => {}))!
  await flush()
  await replay.tryOpen(() => plays++)
  replay.replay()
  await (await f.save(await f.create(), 6)).deliver()
  await replay.tryOpen(() => plays++)
  assert.equal(plays, 3)
  assert.equal(replay.readOnly.value, true)
  assert.equal(replay.confirmed.value?.version, 1)
  gate.refresh()
  await flush()
  assert.equal(gate.readOnly.value, true)
  assert.equal(gate.state.value, 'ready')
  assert.equal(gate.confirmed.value, key)
  assert.equal(locks, 1)
  const archive = scope.run(() => useEnvelopeTask(id, session, visible, () => {}, 1))!
  const mismatch = scope.run(() => useEnvelopeTask(id, session, visible, () => {}, 2))!
  await flush()
  assert.equal(archive.state.value, 'ready')
  assert.equal(archive.readOnly.value, true)
  assert.equal(mismatch.state.value, 'unavailable')
  const ui = scope.run(() => useReportLetters({ key, visible, recheck: gate.refresh },
    { year: 2026, through: '2026-12-01', companions: ['codex'] }, ref(true)))!
  assert.ok(await ui.initial)
  assert.equal(ui.readOnly.value, true)
  await ui.copy('codex', 'create')
  assert.equal(writes, 0)
  session.value = null
  assert.equal(gate.confirmed.value, undefined)
  assert.equal(archive.confirmed.value, undefined)
})

test('another tab deleting the open version locks the reader after the owner status check', async (t) => {
  const { deleteReport } = await import('./home/report-deletion.ts')
  const f = await setup(t)
  const book = await f.create()
  await (await f.save(book, 1)).deliver()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { BroadcastChannel, navigator: {} } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  })
  const missing = Promise.withResolvers<undefined>()
  let reads = 0
  t.mock.method(globalThis, 'fetch', async () => {
    reads++
    const data = await getTask(f.orm, f.owner, book.taskId)
    if (!data) missing.resolve(undefined)
    return Response.json({ success: !!data, data }, { status: data ? 200 : 404 })
  })
  const scope = effectScope()
  const gate = scope.run(() => useEnvelopeTask(ref(book.taskId), ref(f.owner), ref(true), () => {}))!
  const manager = new BroadcastChannel('wrapped:report-deletion')
  t.after(() => { scope.stop(); manager.close() })
  await flush()
  await gate.tryOpen(() => {})
  assert.equal(gate.confirmed.value?.reportId, book.reportId)
  await deleteReport(f.db, f.owner, book.reportId)
  manager.postMessage(book.reportId)
  await missing.promise
  await flush()
  assert.equal(gate.confirmed.value, undefined)
  assert.equal(gate.state.value, 'unavailable')
  assert.equal(reads, 3)
})

test('overview separates idle, delayed loading, empty, error, retry and refreshing without showing another owner', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const scope = effectScope()
  t.after(() => scope.stop())
  const owner = ref('first')
  const open = ref(false)
  const report = { reportId: crypto.randomUUID(), year: 2026, agent: 'legacy', current: null, deleting: false,
    tasks: ['all', 'codex', 'claude', 'grok', 'antigravity'].map(agent => ({
      taskId: crypto.randomUUID(), agent, status: 'awaiting_upload', credentialExpired: false,
    })) }
  let data: unknown = []
  let status = 200
  let delay = 750
  const signals: AbortSignal[] = []
  t.mock.method(globalThis, 'fetch', (_url: string, init: RequestInit) => {
    signals.push(init.signal!)
    const response = Response.json({ success: status === 200, data }, { status })
    // Even a transport ignoring abort cannot overwrite a later identity's result.
    return new Promise(resolve => setTimeout(() => resolve(response), delay))
  })
  const ui = scope.run(() => useReportAccess(owner, open))!
  const tick = async (ms: number) => { t.mock.timers.tick(ms); await flush() }
  assert.equal(ui.panelState.value, 'idle')
  open.value = true
  await tick(749)
  assert.equal(ui.panelState.value, 'loading')
  await tick(1)
  assert.equal(ui.panelState.value, 'empty')
  open.value = false
  status = 503
  open.value = true
  await tick(750)
  assert.equal(ui.panelState.value, 'error')
  delay = 3000
  status = 200
  data = [report]
  const retry = ui.load()
  await tick(2999)
  assert.equal(ui.panelState.value, 'loading')
  await tick(1)
  await retry
  assert.equal(ui.panelState.value, 'ready')
  assert.deepEqual(ui.reports.value, [report])
  const previous = ui.reports.value
  status = 503
  void ui.load()
  assert.equal(ui.panelState.value, 'refreshing')
  assert.equal(ui.reports.value, previous)
  await tick(3000)
  assert.equal(ui.refreshFailed.value, true)
  assert.equal(ui.reports.value, previous)
  status = 200
  void ui.load()
  assert.equal(ui.refreshFailed.value, false)
  await tick(3000)
  assert.equal(ui.panelState.value, 'ready')
  void ui.load()
  const old = signals.at(-1)
  owner.value = 'second'
  assert.equal(old?.aborted, true)
  assert.equal(open.value, false)
  assert.equal(ui.panelState.value, 'idle')
  assert.deepEqual(ui.reports.value, [])
  delay = 750
  data = []
  open.value = true
  await tick(750)
  await tick(3000)
  assert.equal(ui.panelState.value, 'empty')
  assert.deepEqual(ui.reports.value, [])
  for (const tasks of [[...report.tasks, report.tasks[0]], [report.tasks[0], report.tasks[0]]]) {
    data = [{ ...report, tasks }]
    void ui.load()
    await tick(750)
    assert.equal(ui.panelState.value, 'error')
  }
  data = [report]
  void ui.load()
  await tick(750)
  status = 403
  void ui.load()
  await tick(750)
  assert.equal(ui.panelState.value, 'error')
  assert.deepEqual(ui.reports.value, [])
})
