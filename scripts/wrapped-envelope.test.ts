import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { drizzle } from 'drizzle-orm/d1'
import { effectScope, ref } from 'vue'
import { envelopeState, pollDelay, useEnvelopeTask } from '../app/composables/useEnvelopeTask.ts'
import { fixture } from './home/test-fixture.ts'
import { synthetic } from './home/synthetic.ts'
import { cancelTask, createTask, getTask } from './home/server/services/report-tasks.ts'
import { upload } from './home/upload.ts'
import { collection } from './home/letters/owner.ts'

const taskId = crypto.randomUUID()
const ready = { taskId, year: 2026, reportId: crypto.randomUUID(), version: 1, isCurrent: true,
  status: 'ready', canCancel: false, recoverable: false }
const success = (data: unknown, status = 200) => Response.json({ success: true, data }, { status })
const pending = { ...ready, version: null, isCurrent: false, status: 'awaiting_upload', canCancel: true }

function setup(t: TestContext, handler: (id: string, signal: AbortSignal) => Promise<Response>, id: string = taskId) {
  const scope = effectScope()
  const visible = ref(false)
  const session = ref<string | null | undefined>('local-session')
  const task = ref(id)
  const calls: { url: string, init: RequestInit }[] = []
  let plays = 0
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return handler(url.split('/').pop()!, init.signal!)
  })
  const gate = scope.run(() => useEnvelopeTask(task, session, visible, () => {}))!
  t.after(() => scope.stop())
  async function resume() {
    visible.value = false
    visible.value = true
    await flush()
  }
  return { task, session, visible, calls, gate, resume, dispose: () => scope.stop(),
    click: () => gate.tryOpen(() => { plays++ }), plays: () => plays }
}

test('only a complete owner response for the requested current report can unlock', () => {
  assert.equal(envelopeState(ready, taskId), 'ready')
  for (const changes of [{ taskId: crypto.randomUUID() }, { year: 2025 }, { reportId: null },
    { version: null }, { version: 0 }, { version: 1.1 }, { isCurrent: 'true' }, { isCurrent: false },
    { submissionToken: 'private' }, { status: 'READY' }, { status: 'accepted' }, { status: 'processing' }]) {
    assert.notEqual(envelopeState({ ...ready, ...changes }, taskId), 'ready')
  }
  for (const [status, canCancel, recoverable, expected] of [
    ['awaiting_upload', true, false, 'awaiting_upload'], ['awaiting_upload', true, true, 'reserved'],
    ['queued', false, false, 'queued'], ['processing', true, true, 'recoverable'],
    ['failed', false, true, 'failed'], ['expired', true, true, 'expired'], ['expired', false, false, 'closed'],
  ]) assert.equal(envelopeState({ ...pending, status, canCancel, recoverable }, taskId), expected)
})

test('no task or session never queries, old requests cannot unlock after switch, hide, logout or disposal', async (t) => {
  const replies: ((response: Response) => void)[] = []
  const ui = setup(t, () => new Promise(resolve => replies.push(resolve)), '')
  await ui.resume()
  assert.equal(ui.gate.state.value, 'missing')
  ui.task.value = 'not-an-id'
  ui.session.value = undefined
  ui.task.value = taskId
  assert.equal(ui.calls.length, 0)
  ui.session.value = 'session'
  const next = crypto.randomUUID()
  ui.task.value = next
  assert.equal(ui.calls[0]!.init.signal?.aborted, true)
  replies[0]!(success(ready))
  await flush()
  assert.equal(ui.gate.state.value, 'checking')
  ui.visible.value = false
  ui.visible.value = true
  ui.session.value = null
  for (const index of [1, 2]) {
    assert.equal(ui.calls[index]!.init.signal?.aborted, true)
    replies[index]!(success({ ...ready, taskId: next }))
  }
  await flush()
  assert.equal(ui.gate.state.value, 'signedOut')
  ui.session.value = 'another'
  ui.dispose()
  assert.equal(ui.calls[3]!.init.signal?.aborted, true)
  replies[3]!(success({ ...ready, taskId: next }))
  await flush()
  assert.equal(ui.plays(), 0)
  assert.notEqual(ui.gate.state.value, 'ready')
})

test('5/15/30 second jitter, single flight, background pause, immediate resume and ready stop', async (t) => {
  assert.deepEqual([1, 6, 7, 14, 15, 300].map(n => pollDelay(n, 0.5)), [5000, 5000, 15000, 15000, 30000, 30000])
  assert.equal(pollDelay(1, 0), 4500)
  assert.equal(pollDelay(15, 1), 33000)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() })
  t.mock.method(Math, 'random', () => 0.5)
  let finish!: (response: Response) => void
  let n = 0
  const ui = setup(t, async () => {
    n++
    if (n === 1) return new Promise(resolve => { finish = resolve })
    return success(n === 2 ? { ...pending, status: 'processing' } : ready)
  })
  await ui.resume()
  t.mock.timers.tick(600000)
  assert.equal(n, 1)
  finish(success(pending))
  await flush()
  await ui.click()
  assert.equal(ui.plays(), 0)
  t.mock.timers.tick(4999)
  assert.equal(n, 1)
  t.mock.timers.tick(1)
  await flush()
  assert.equal(ui.gate.state.value, 'processing')
  ui.visible.value = false
  t.mock.timers.tick(900000)
  assert.equal(n, 2)
  await ui.resume()
  assert.equal(ui.gate.state.value, 'ready')
  t.mock.timers.tick(900000)
  assert.equal(n, 3)
  assert.equal(ui.plays(), 0)
  await Promise.all([ui.click(), ui.click()])
  await ui.resume()
  await ui.click()
  assert.equal(ui.plays(), 1)
  for (const { url, init } of ui.calls) {
    assert.equal(url, '/api/report-tasks/' + taskId)
    assert.equal(init.credentials, 'same-origin')
    assert.equal(init.method, 'GET')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.equal(init.body, undefined)
  }
})

test('429 and 503 respect numeric and date Retry-After even after foregrounding', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1800000000000 })
  t.mock.method(Math, 'random', () => 0)
  const replies = [
    new Response(null, { status: 429, headers: { 'Retry-After': '60' } }),
    new Response(null, { status: 503, headers: { 'Retry-After': new Date(Date.now() + 150000).toUTCString() } }),
    success(ready),
  ]
  const ui = setup(t, async () => replies.shift()!)
  await ui.resume()
  assert.equal(ui.gate.state.value, 'limited')
  for (const delay of [60000, 90000]) {
    const count = ui.calls.length
    t.mock.timers.tick(delay - 1)
    await ui.resume()
    assert.equal(ui.calls.length, count)
    t.mock.timers.tick(1)
    await flush()
    assert.equal(ui.calls.length, count + 1)
  }
  assert.equal(ui.gate.state.value, 'ready')
})

test('network, worker errors, 202, malformed results and stale click never open a letter', async (t) => {
  const replies = [undefined, new Response(null, { status: 500 }), success(ready, 202),
    new Response('<html>'), Response.json({ success: false, data: ready }), success(ready),
    success({ ...ready, isCurrent: false }), new Response(null, { status: 401 }), new Response(null, { status: 404 })]
  const ui = setup(t, async () => {
    const response = replies.shift()
    if (!response) throw new Error('offline')
    return response
  })
  for (let i = 0; i < 5; i++) {
    await ui.resume()
    assert.equal(ui.gate.state.value, 'retry')
  }
  await ui.resume()
  await ui.click()
  assert.equal(ui.gate.state.value, 'superseded')
  assert.equal(ui.plays(), 0)
  await ui.resume()
  assert.equal(ui.gate.state.value, 'signedOut')
  await ui.resume()
  assert.equal(ui.gate.state.value, 'unavailable')
})

test('owner GET tracks real submission, recovery, consumer, absent letters and version replacement without writes', async (t) => {
  const f = await fixture(t)
  const db = drizzle(f.env.WRAPPED_DB)
  const owner = 'envelope-test'
  const create = () => createTask(db, owner, 'codex')
  async function enqueue(task: Awaited<ReturnType<typeof create>>) {
    const response = await upload(new Request('https://example.org/api/report-tasks/' + task.taskId + '/submit', {
      method: 'POST', headers: { Authorization: 'Bearer ' + task.submissionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify(synthetic(1, 2, false, 4)),
    }), f.env, task.taskId)
    assert.equal(response.status, 202)
    return f.messages.pop()!
  }
  const first = await create()
  const ui = setup(t, async id => success(await getTask(db, owner, id)), first.taskId)
  await ui.resume()
  assert.equal(ui.gate.state.value, 'awaiting_upload')
  const message = await enqueue(first)
  await ui.resume()
  assert.equal(ui.gate.state.value, 'queued')
  f.sql.prepare("UPDATE report_tasks SET status='processing', updated_at=unixepoch()-901 WHERE id=?").run(first.taskId)
  await ui.resume()
  assert.equal(ui.gate.state.value, 'recoverable')
  await ui.click()
  assert.equal(ui.plays(), 0)
  await f.deliver([message])
  const changes = () => f.sql.prepare('SELECT total_changes() AS n').get()!.n
  const before = changes()
  await ui.resume()
  assert.equal(ui.gate.state.value, 'ready')
  assert.equal((await collection(f.env.WRAPPED_DB, owner, first.reportId))?.received, 0)
  assert.equal(changes(), before)
  const second = await create()
  ui.task.value = second.taskId
  await flush()
  assert.equal(ui.gate.state.value, 'awaiting_upload')
  await f.deliver([await enqueue(second)])
  await ui.resume()
  assert.equal(ui.gate.state.value, 'ready')
  ui.task.value = first.taskId
  await flush()
  assert.equal(ui.gate.state.value, 'superseded')
  const third = await createTask(db, owner, 'codex', new Date(Date.now() - 31 * 60000))
  ui.task.value = third.taskId
  await flush()
  await ui.resume()
  assert.equal(ui.gate.state.value, 'expired')
  await cancelTask(db, owner, third.taskId, third.tokenVersion)
  await ui.resume()
  assert.equal(ui.gate.state.value, 'closed')
})

test('a stale open check cannot play after another task wins or the page is hidden', async (t) => {
  const replies: ((response: Response) => void)[] = []
  const ui = setup(t, () => new Promise(resolve => replies.push(resolve)))
  await ui.resume()
  replies.shift()!(success(ready))
  await flush()
  const opening = ui.click()
  ui.visible.value = false
  replies.shift()!(success(ready))
  await opening
  assert.equal(ui.plays(), 0)
  await ui.resume()
  replies.shift()!(success(ready))
  await flush()
  const next = ui.click()
  ui.task.value = crypto.randomUUID()
  replies.shift()!(success(ready))
  replies.shift()!(success({ ...pending, taskId: ui.task.value }))
  await next
  await flush()
  assert.equal(ui.plays(), 0)
  assert.equal(ui.gate.state.value, 'awaiting_upload')
})

test('failed, cancelled and superseded reports stop their timers and never authorize playback', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() })
  const replies = [{ ...pending, status: 'failed' }, { ...pending, status: 'expired', canCancel: false },
    { ...ready, isCurrent: false }]
  const ui = setup(t, async () => success(replies.shift()))
  for (const state of ['failed', 'closed', 'superseded']) {
    await ui.resume()
    assert.equal(ui.gate.state.value, state)
    const count = ui.calls.length
    t.mock.timers.tick(3600000)
    await ui.click()
    assert.equal(ui.calls.length, count)
  }
  assert.equal(ui.plays(), 0)
})
