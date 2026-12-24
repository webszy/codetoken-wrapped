import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, ref } from 'vue'
import { drizzle } from 'drizzle-orm/d1'
import { fixture } from './home/test-fixture.ts'
import { randomToken } from './home/credential.ts'
import { cancelTask, createTask, getTask, reissueToken, verifySubmissionToken } from './home/server/services/report-tasks.ts'
import { useCollectionPrompt } from '../app/composables/useCollectionPrompt.ts'
import { usePromptTask } from '../app/composables/usePromptTask.ts'
import { usePromptLogin } from '../app/composables/usePromptLogin.ts'
import { writePrompt } from '../app/utils/prompt-clipboard.ts'
import { createTaskPrompt, createWrappedPrompt, wrappedOrigin } from '../app/constants/prompt.ts'
import { collectorDigest, skillDigest } from '../app/constants/collector-integrity.ts'
import { schemaDigest, specDigest } from '../app/constants/collection-integrity.ts'
import { products, type Product } from '../shared/wrapped/products.ts'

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
  const agent = ref<Product | undefined>('codex')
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
    assert.deepEqual(Object.keys(payload ?? {}), change ? ['tokenVersion'] : id ? [] : payload.operation === 'create' ? ['operation', 'agent'] : ['operation', 'agent', 'reportId'])
    assert.ok(url.startsWith('/api/report-tasks') && !url.includes('?') && !url.includes('ctw1_'))
    const user = owner.value!
    const data = change === 'reissue' ? await reissueToken(db, user, id!, payload.tokenVersion)
      : change === 'cancel' ? await cancelTask(db, user, id!, payload.tokenVersion)
        : id ? await getTask(db, user, id) : await createTask(db, user, payload.agent, undefined, payload.reportId)
    if (!data || data.error) return Response.json({}, { status: 409 })
    last = data.taskId
    const status = 'reused' in data && !data.reused ? 201 : 200
    return Response.json({ success: true, data }, { status })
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
  agent.value = 'codex'
  owner.value = 'synthetic'
  const second = start()
  await nextTick()
  assert.equal(agent.value, 'grok')
  assert.equal(consent, 2)
  second.dispose()
  for (const obsolete of ['all', 'unknown']) {
    stored = JSON.stringify({ agent: obsolete, until: Date.now() + 60000 })
    agent.value = 'codex'
    const resumed = start()
    await nextTick()
    assert.equal(agent.value, undefined)
    assert.equal(stored, '')
    resumed.begin()
    assert.equal(await state.prepare(), undefined)
    assert.equal(consent, 2)
    resumed.dispose()
  }
  assert.deepEqual(calls, [])
})

test('cancelling before Clerk loads or leaving a popup open past the deadline clears the pending action', async (t) => {
  const agent = ref<Product | undefined>('claude')
  const owner = ref<string | null>()
  const open = ref(false)
  let stored = ''
  replace(t, globalThis, 'sessionStorage', {
    setItem: (_: string, value: string) => { stored = value }, removeItem: () => { stored = '' },
  })
  let consent = 0
  const scope = effectScope()
  t.after(() => scope.stop())
  const flow = scope.run(() => usePromptLogin(agent, owner, open, () => { open.value = true }, () => { consent++ }))!
  flow.begin()
  await nextTick()
  open.value = false
  await nextTick()
  assert.equal(stored, '')
  owner.value = 'synthetic'
  await nextTick()
  assert.equal(consent, 0)
  owner.value = null
  flow.begin()
  await nextTick()
  const until = JSON.parse(stored).until
  t.mock.method(Date, 'now', () => until)
  open.value = false
  owner.value = 'synthetic'
  await nextTick()
  assert.equal(consent, 0)
  assert.equal(stored, '')
})

test('four selections use the issued task, validated scope, real paths and identical clipboard text', async (t) => {
  const { state, agent, owner, calls, id, db } = await setup(t)
  let copied = ''
  replace(t, globalThis, 'ClipboardItem', undefined)
  replace(t, navigator, 'clipboard', { writeText: async (text: string) => { copied = text } })
  for (const source of products) {
    agent.value = source
    assert.equal(state.text.value, '')
    assert.equal(await writePrompt(() => state.prepare()), true)
    assert.ok(copied === state.text.value)
    const parameter = source === 'claude' ? 'claude-code' : source === 'grok' ? 'grok-cli' : source
    for (const pin of [skillDigest, collectorDigest, wrappedOrigin + '/skill.md', '--agent ' + parameter + ' --year 2026',
      wrappedOrigin + '/api/report-tasks/' + id() + '/submit', 'Expires at (UTC)', specDigest, schemaDigest,
      'Script Mode', 'Agent Mode', 'Only an explicit Yes', '110000', '120000', 'Retry-After', 'CONTENT_CONFLICT']) {
      assert.ok(copied.includes(pin))
    }
    assert.ok(!/synthetic|Clerk|sk_live_|session_token|curl /i.test(copied))
    assert.equal(copied.match(/ctw1_[a-f0-9]{64}/g)?.length, 1)
    assert.equal(copied.match(/method:"POST"/g)?.length, 1)
    const token = copied.match(/ctw1_[a-f0-9]{64}/)?.[0]
    assert.ok(token)
    assert.ok(await verifySubmissionToken(db, { id: id(), clerkUserId: owner.value!, agent: source, year: 2026 }, token))
  }
  assert.equal(calls.length, 4)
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

test('lost creation response recovers a pending task without rotating or cancelling it automatically', async (t) => {
  const { state, id, db, calls } = await setup(t)
  const service = fetch
  replace(t, globalThis, 'fetch', async (...args: Parameters<typeof fetch>) => {
    await service(...args)
    throw new Error('lost response')
  })
  assert.equal(await state.prepare(), undefined)
  const original = id()
  replace(t, globalThis, 'fetch', service)
  assert.equal(await state.prepare(), undefined)
  assert.equal(id(), original)
  assert.equal(state.decision.value?.canCancel, true)
  assert.equal(state.decision.value?.action, 'reissue')
  assert.doesNotMatch(state.decision.value!.description, /original data/)
  assert.deepEqual(calls, ['create', 'create', 'read'])
  await state.prepare('cancel')
  assert.equal((await getTask(db, 'synthetic', original))?.status, 'expired')
  assert.equal(calls.at(-1), 'cancel')
  assert.equal(state.text.value, '')
  assert.ok(await state.prepare('create'))
  assert.notEqual(id(), original)
})

test('a temporary status error hides the prompt until the same generation is confirmed', async (t) => {
  const { state, calls, db, id } = await setup(t)
  const original = await state.prepare()
  assert.ok(original)
  const service = fetch
  for (const status of [503, 429]) {
    replace(t, globalThis, 'fetch', async () => Response.json({}, { status }))
    assert.equal(await state.prepare(), undefined)
    assert.equal(state.text.value, '')
    replace(t, globalThis, 'fetch', service)
    if (status === 503) assert.ok(await state.prepare() === original)
  }
  await reissueToken(db, 'synthetic', id(), 1)
  assert.equal(await state.prepare(), undefined)
  assert.equal(state.text.value, '')
  assert.equal(state.decision.value?.action, 'reissue')
  assert.deepEqual(calls, ['create', 'read', 'read'])
})

test('metadata cannot supply a credential and creation requires a 201 with a ticket', async (t) => {
  const { state, id } = await setup(t)
  assert.ok(await state.prepare())
  const data = { taskId: id(), tokenVersion: 1, year: 2026, agent: 'codex', status: 'awaiting_upload',
    expiresAt: new Date(Date.now() + 60000).toISOString(), submissionToken: 'ctw1_' + randomToken() }
  for (const response of [
    Response.json({ success: true, data }),
    Response.json({ success: true, data: { ...data, reused: true } }),
    Response.json({ success: true, data: { ...data, reused: false } }),
    Response.json({ success: true, data: { ...data, reused: false, submissionToken: undefined } }, { status: 201 }),
  ]) {
    replace(t, globalThis, 'fetch', async () => response)
    assert.equal(await state.prepare(), undefined)
    assert.ok(state.notice.value)
    assert.equal(state.text.value, '')
    state.reset()
  }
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
  const ticket = { taskId: crypto.randomUUID(), year: 2026, agent: 'codex' as const,
    submissionToken: 'ctw1_' + randomToken(), expiresAt: new Date(Date.now() + 50000).toISOString() }
  for (const invalid of [{ taskId: '../other' }, { year: 2025 }, { expiresAt: new Date(0).toISOString() },
    { submissionToken: ticket.submissionToken + '\nextra' }]) {
    assert.throws(() => createTaskPrompt('codex', { ...ticket, ...invalid }))
  }
  assert.throws(() => createTaskPrompt('grok', ticket))
})

test('a stale regeneration stays bound on conflict and retry, even after deletion', async (t) => {
  const { state } = await setup(t)
  const reportId = crypto.randomUUID()
  const requests: unknown[] = []
  replace(t, globalThis, 'fetch', async (_: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)))
    return Response.json({}, { status: 409 })
  })
  state.selectReport(reportId)
  await state.prepare()
  await state.prepare()
  assert.deepEqual(requests, Array(2).fill({ operation: 'regenerate', agent: 'codex', reportId }))
  assert.equal(state.text.value, '')
})

test('guest copy, tab refresh and login only offer upload for the copied product, with explicit full fallback', async (t) => {
  const { state, agent, owner, calls, id, sql } = await setup(t)
  const records = new Map<string, string>()
  replace(t, globalThis, 'sessionStorage', {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  })
  let copied = ''
  let deny = true
  replace(t, globalThis, 'ClipboardItem', undefined)
  replace(t, navigator, 'clipboard', { writeText: async (text: string) => {
    if (deny) throw Error('Denied')
    copied = text
  } })
  owner.value = null
  agent.value = 'grok'
  let flow = useCollectionPrompt(agent, owner)
  const copy = (full = false) => flow.copyPrompt(createWrappedPrompt(wrappedOrigin, agent.value!),
    workflow => state.prepare(state.decision.value?.action, workflow),
    async () => true, new AbortController().signal, full)
  const taskCount = () => sql.prepare('SELECT COUNT(*) AS n FROM report_tasks').get()!.n
  const before = taskCount()
  assert.equal(flow.label.value, 'Copy Prompt')
  await assert.rejects(copy(), /Denied/)
  assert.equal(records.size, 0)
  deny = false
  assert.equal(await copy(), true)
  assert.match(copied, /Collect Only/)
  assert.match(copied, /--agent grok-cli/)
  assert.doesNotMatch(copied, /ctw1_|Submission credential|Task ID|\/api\/|submitApproved/)
  const stored = [...records.values()]
  assert.equal(stored.length, 1)
  const record = JSON.parse(stored[0]!)
  assert.deepEqual(record, { agent: 'grok', year: 2026, copiedAt: record.copiedAt })
  assert.ok(Number.isSafeInteger(record.copiedAt))
  owner.value = 'synthetic'
  assert.equal(flow.label.value, 'Copy Upload Prompt')
  agent.value = 'codex'
  flow = useCollectionPrompt(agent, owner)
  flow.restoreCollections()
  assert.equal(agent.value, 'grok')
  assert.equal(flow.mode.value, 'upload')
  assert.deepEqual(calls, [])
  assert.equal(taskCount(), before)
  assert.equal(await copy(), true)
  assert.deepEqual(calls, ['create'])
  const short = copied
  assert.match(short, /Upload Only/)
  assert.ok(short.includes(id()) && short.includes(skillDigest))
  assert.doesNotMatch(short, /--agent|wrapped\.mjs|Script Mode|Agent Mode/)
  const token = short.match(/ctw1_[a-f0-9]{64}/)![0]
  assert.equal(await copy(true), true)
  assert.match(copied, /Full Workflow/)
  assert.ok(copied.includes(token))
  assert.equal(await copy(), true)
  assert.equal(copied, short)
  assert.deepEqual(calls, ['create', 'read', 'read'])
  owner.value = 'different'
  assert.equal(state.text.value, '')
  assert.equal(state.taskId(), undefined)
  assert.equal(await copy(), true)
  assert.ok(!copied.includes(token))
  agent.value = 'claude'
  assert.equal(state.text.value, '')
  assert.equal(flow.label.value, 'Copy Prompt')
  assert.equal(await copy(), true)
  assert.match(copied, /Full Workflow/)
  assert.match(copied, /--agent claude-code/)
  assert.deepEqual([...records.values()], stored)
  agent.value = 'grok'
  assert.equal(flow.mode.value, 'upload')
  records.clear()
  flow = useCollectionPrompt(agent, owner)
  flow.restoreCollections()
  assert.equal(flow.mode.value, 'full')
})

test('tab hints reject mismatched products, old years, invalid time and interrupted copies', async (t) => {
  const { agent, owner, calls } = await setup(t)
  replace(t, globalThis, 'sessionStorage', {
    getItem: (key: string) => {
      const product = key.split(':').at(-1)
      if (product === 'codex') return '{'
      return JSON.stringify({ agent: product === 'grok' ? 'codex' : product,
        year: product === 'claude' ? 2025 : 2026, copiedAt: product === 'antigravity' ? -1 : Date.now() })
    },
    setItem: () => assert.fail('unexpected write'),
  })
  const flow = useCollectionPrompt(agent, owner)
  flow.restoreCollections()
  for (const product of products) {
    agent.value = product
    assert.equal(flow.mode.value, 'full')
  }
  owner.value = null
  replace(t, globalThis, 'ClipboardItem', undefined)
  replace(t, navigator, 'clipboard', { writeText: async () => assert.fail('unexpected copy') })
  const written = await flow.copyPrompt(createWrappedPrompt(wrappedOrigin, agent.value!), async () => assert.fail(),
    async () => { owner.value = 'another'; return true }, new AbortController().signal)
  assert.equal(written, false)
  assert.equal(flow.mode.value, 'full')
  assert.deepEqual(calls, [])
})

test('mixed client versions offer recovery without silently changing operation or reissuing', async (t) => {
  const { state } = await setup(t)
  const target = crypto.randomUUID()
  state.selectReport(target)
  const calls: unknown[] = []
  let code = 'INVALID_REQUEST'
  replace(t, globalThis, 'fetch', async (_: string, init: RequestInit) => {
    calls.push(JSON.parse(String(init.body)))
    const update = code === 'CLIENT_UPDATE_REQUIRED'
    return Response.json({ success: false, data: null, code: update ? 'INVALID_REQUEST' : code },
      { status: 400, headers: update ? { 'X-Wrapped-Recovery': code } : {} })
  })
  for (code of ['INVALID_REQUEST', 'CLIENT_UPDATE_REQUIRED', 'OTHER']) {
    assert.equal(await state.prepare(), undefined)
    assert.equal(state.text.value, '')
    assert.equal(state.decision.value, undefined)
    assert.equal(state.notice.value.includes('Refresh this page'), code !== 'OTHER')
    assert.equal(state.notice.value.includes('has been updated'), code === 'CLIENT_UPDATE_REQUIRED')
  }
  assert.deepEqual(calls, Array(3).fill({ operation: 'regenerate', agent: 'codex', reportId: target }))
})

test('fresh prompts preserve local JSON across Skill digest changes and require new review', () => {
  for (const agent of products) {
    const ticket = { taskId: crypto.randomUUID(), submissionToken: 'ctw1_' + randomToken(), agent, year: 2026,
      expiresAt: new Date(Date.now() + 60000).toISOString() }
    const upload = createTaskPrompt(agent, ticket, 'upload')
    assert.ok(upload.length < 1100)
    assert.match(upload, /On mismatch or expiry stop, keep JSON private/)
    assert.match(upload, /fresh explicit approval/)
    assert.doesNotMatch(upload, /wrapped\.mjs|--agent/)
    for (const prompt of [upload, createTaskPrompt(agent, ticket), createWrappedPrompt(wrappedOrigin, agent)]) {
      assert.ok(prompt.includes(skillDigest))
      assert.match(prompt, /refresh CodeToken Wrapped/)
    }
  }
})
