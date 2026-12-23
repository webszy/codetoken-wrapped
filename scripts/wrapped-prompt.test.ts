import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, ref } from 'vue'
import { drizzle } from 'drizzle-orm/d1'
import { fixture } from './home/test-fixture.ts'
import { randomToken } from './home/credential.ts'
import { cancelTask, createTask, getTask, reissueToken, verifySubmissionToken } from './home/server/services/report-tasks.ts'
import { usePromptTask } from '../app/composables/usePromptTask.ts'
import { usePromptLogin } from '../app/composables/usePromptLogin.ts'
import { writePrompt } from '../app/utils/prompt-clipboard.ts'
import { createTaskPrompt, wrappedOrigin } from '../app/constants/prompt.ts'
import { collectorDigest, skillDigest } from '../app/constants/collector-integrity.ts'
import { rainAgents, type RainAgent } from '../app/constants/rain-content.ts'

function replace(t: TestContext, target: object, key: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(target, key)
  Object.defineProperty(target, key, { configurable: true, value })
  t.after(() => {
    if (previous) Object.defineProperty(target, key, previous)
    else Reflect.deleteProperty(target, key)
  })
}

// No socket, Clerk session, real history, upload or system clipboard. Preserve the
// JSON round trip (including Drizzle dates) between the actual services and UI.
async function setup(t: TestContext) {
  const f = await fixture(t)
  const db = drizzle(f.env.WRAPPED_DB)
  const agent = ref<RainAgent>('all')
  const owner = ref<string | null>('synthetic')
  const calls: string[] = []
  let last = ''
  const scope = effectScope()
  const state = scope.run(() => usePromptTask(agent, owner))!
  t.after(() => scope.stop())
  replace(t, globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const [, , , id, change] = url.split('/')
    const payload = init.body && JSON.parse(String(init.body))
    calls.push(change ?? (id ? 'read' : 'create'))
    assert.equal(init.cache, 'no-store')
    assert.equal(init.credentials, 'same-origin')
    assert.equal(init.redirect, 'error')
    assert.equal(init.method, payload ? 'POST' : 'GET')
    assert.deepEqual(Object.keys(payload ?? {}), change ? ['tokenVersion'] : id ? [] : ['agent'])
    assert.ok(url.startsWith('/api/report-tasks') && !url.includes('?') && !url.includes('ctw1_'))
    const user = owner.value!
    const data = change === 'reissue' ? await reissueToken(db, user, id!, payload.tokenVersion)
      : change === 'cancel' ? await cancelTask(db, user, id!, payload.tokenVersion)
        : id ? await getTask(db, user, id) : await createTask(db, user, payload.agent)
    if (!data || data.error) return Response.json({}, { status: 409 })
    last = data.taskId
    return Response.json({ success: true, data })
  })
  return { state, agent, owner, db, calls, sql: f.sql, id: () => last }
}

test('login cancellation, popup and redirect only resume consent and never create a task', async (t) => {
  const { agent, owner, calls, state } = await setup(t)
  owner.value = null
  agent.value = 'grok'
  assert.equal(await state.prepare(), undefined)
  let stored = ''
  replace(t, globalThis, 'sessionStorage', {
    getItem: () => stored || null, setItem: (_: string, value: string) => { stored = value }, removeItem: () => { stored = '' },
  })
  const login = ref(false)
  let consent = 0
  const start = () => {
    const scope = effectScope()
    const flow = scope.run(() => usePromptLogin(agent, owner, login, () => { login.value = true }, () => { consent++ }))!
    flow.restore()
    return { ...flow, dispose: () => scope.stop() }
  }
  const first = start()
  first.begin()
  await nextTick()
  assert.deepEqual(Object.keys(JSON.parse(stored)), ['agent', 'until'])
  login.value = false
  await nextTick()
  assert.equal(consent, 0)
  assert.equal(stored, '')
  first.begin()
  owner.value = 'synthetic'
  login.value = false
  await nextTick()
  assert.equal(consent, 1)
  owner.value = null
  first.begin()
  first.dispose()
  login.value = false
  agent.value = 'all'
  owner.value = 'synthetic'
  const second = start()
  await nextTick()
  assert.equal(agent.value, 'grok')
  assert.equal(consent, 2)
  second.dispose()
  assert.deepEqual(calls, [])
})

test('five selections use the issued task, validated scope, real paths and identical clipboard text', async (t) => {
  const { state, agent, owner, calls, id, db } = await setup(t)
  let copied = ''
  replace(t, globalThis, 'ClipboardItem', undefined)
  replace(t, navigator, 'clipboard', { writeText: async (text: string) => { copied = text } })
  for (const source of rainAgents) {
    agent.value = source
    assert.equal(state.text.value, '')
    assert.equal(await writePrompt(() => state.prepare()), true)
    assert.ok(copied === state.text.value)
    const parameter = source === 'claude' ? 'claude-code' : source === 'grok' ? 'grok-cli' : source
    for (const pin of [skillDigest, collectorDigest, wrappedOrigin + '/skill.md', '--agent ' + parameter + ' --year 2026',
      wrappedOrigin + '/api/report-tasks/' + id() + '/submit', 'Do not upload anything', 'Expires at (UTC)']) {
      assert.ok(copied.includes(pin))
    }
    assert.ok(!/synthetic|Clerk|sk_live_|session_token|curl |method:.*POST/i.test(copied))
    const token = copied.match(/ctw1_[a-f0-9]{64}/)?.[0]
    assert.ok(token)
    assert.ok(await verifySubmissionToken(db, { id: id(), clerkUserId: owner.value!, agent: source, year: 2026 }, token))
  }
  assert.equal(calls.length, 5)
  owner.value = null
  assert.equal(state.text.value, '')
})

test('double click admits once, repeat checks status, reload requires deliberate rotation', async (t) => {
  const { state, calls, db, id } = await setup(t)
  const [initial, duplicate] = await Promise.all([state.prepare(), state.prepare()])
  assert.ok(initial)
  assert.equal(duplicate, undefined)
  assert.ok(await state.prepare() === initial)
  assert.deepEqual(calls, ['create', 'read'])
  state.reset()
  assert.equal(await state.prepare(), undefined)
  assert.equal(state.decision.value?.action, 'reissue')
  assert.equal((await getTask(db, 'synthetic', id()))?.tokenVersion, 1)
  const current = await state.prepare('reissue')
  assert.ok(current && current !== initial)
  assert.equal((await getTask(db, 'synthetic', id()))?.tokenVersion, 2)
  assert.ok(await state.prepare() === current)
  assert.deepEqual(calls, ['create', 'read', 'create', 'read', 'reissue', 'read'])
})

test('expired prompt is removed, explicit renewal respects the server generation', async (t) => {
  const { state, sql, id } = await setup(t)
  assert.ok(await state.prepare())
  sql.prepare('UPDATE report_tasks SET created_at=0, expires_at=1 WHERE id=?').run(id())
  const now = Date.now()
  const clock = t.mock.method(Date, 'now', () => now + 1900000)
  state.checkExpiry()
  clock.mock.restore()
  assert.equal(state.text.value, '')
  assert.match(state.notice.value, /expired/)
  assert.equal(await state.prepare(), undefined)
  assert.equal(state.decision.value?.action, 'reissue')
  assert.ok(await state.prepare('reissue'))
})

test('in-flight and ready tasks never silently restart, cancellation requires recoverability', async (t) => {
  const { state, sql, id, calls } = await setup(t)
  await state.prepare()
  sql.prepare("UPDATE report_tasks SET status='queued',token_hash=NULL WHERE id=?").run(id())
  assert.equal(await state.prepare(), undefined)
  assert.equal(state.decision.value?.canCancel, false)
  await state.prepare('cancel')
  assert.deepEqual(calls, ['create', 'read'])
  sql.prepare("UPDATE report_tasks SET status='ready' WHERE id=?").run(id())
  assert.equal(await state.prepare(), undefined)
  assert.equal(state.decision.value?.action, 'create')
  assert.deepEqual(calls, ['create', 'read', 'read'])
  assert.ok(await state.prepare('create'))
  sql.prepare("UPDATE report_tasks SET status='processing',token_hash=NULL,updated_at=0 WHERE id=?").run(id())
  await state.prepare()
  assert.equal(state.decision.value?.canCancel, true)
  await state.prepare('cancel')
  assert.equal(calls.at(-1), 'cancel')
  assert.equal(state.decision.value?.action, 'create')
  assert.equal(state.text.value, '')
})

test('late responses after agent/account changes, network errors and expired sessions cannot copy', async (t) => {
  const { state, owner, agent } = await setup(t)
  const pending = state.prepare()
  agent.value = 'claude'
  assert.equal(await pending, undefined)
  const other = state.prepare()
  owner.value = 'second'
  assert.equal(await other, undefined)
  for (const status of [401, 409, 429, 503, 0]) {
    replace(t, globalThis, 'fetch', async () => {
      if (status) return Response.json({}, { status })
      throw new Error('network')
    })
    assert.equal(await state.prepare(), undefined)
    assert.ok(state.notice.value)
    assert.equal(state.text.value, '')
    assert.equal(state.busy.value, false)
  }
})

test('rejected deferred clipboard preserves the prepared text and a denied retry cannot report success', async (t) => {
  const { state, calls } = await setup(t)
  class Item {
    data: Record<string, Promise<Blob>>
    constructor(data: Record<string, Promise<Blob>>) { this.data = data }
  }
  replace(t, globalThis, 'ClipboardItem', Item)
  let value = ''
  replace(t, navigator, 'clipboard', { write: async () => { throw new Error('Denied') } })
  assert.equal(await writePrompt(() => state.prepare()), false)
  assert.ok(state.text.value)
  replace(t, navigator, 'clipboard', { write: async ([item]: Item[]) => { value = await (await item!.data['text/plain']!).text() } })
  assert.equal(await writePrompt(() => state.prepare()), true)
  assert.ok(value === state.text.value)
  assert.deepEqual(calls, ['create', 'read'])
  assert.equal(await writePrompt(async () => undefined), false)
})

test('malformed, expired or mismatched tickets cannot inject instructions', () => {
  const ticket = { taskId: crypto.randomUUID(), year: 2026, agent: 'all' as const,
    submissionToken: 'ctw1_' + randomToken(), expiresAt: new Date(Date.now() + 50000).toISOString() }
  for (const invalid of [{ taskId: '../other' }, { year: 2025 }, { expiresAt: new Date(0).toISOString() },
    { submissionToken: ticket.submissionToken + '\nextra' }]) {
    assert.throws(() => createTaskPrompt('all', { ...ticket, ...invalid }))
  }
  assert.throws(() => createTaskPrompt('grok', ticket))
})
