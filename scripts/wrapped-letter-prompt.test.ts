import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'
import { runInNewContext } from 'node:vm'
import { effectScope, ref } from 'vue'
import { drizzle } from 'drizzle-orm/d1'
import { readLetters } from '../app/composables/useReportLetters.ts'
import { toPersonalLetterData } from '../app/utils/report/letter-data.ts'
import { getReportBody } from './home/server/services/report-body.ts'
import { useLetterPrompt } from '../app/composables/useLetterPrompt.ts'
import { createLetterPrompt, letterProducts } from '../app/constants/letter-prompt.ts'
import { skillDigest, skillVersion, collectorDigest } from '../app/constants/collector-integrity.ts'
import { createTaskPrompt, wrappedOrigin } from '../app/constants/prompt.ts'
import { fixture } from './home/test-fixture.ts'
import { createTask, getTask } from './home/server/services/report-tasks.ts'
import { collection, createLetterTask, renewLetterTask } from './home/letters/owner.ts'
import { products, type Product } from './home/letters/scope.ts'
import { parseLetter } from './home/letters/content.ts'
import { uploadLetter } from './home/letters/upload.ts'
import { upload } from './home/upload.ts'
import { randomToken, sha256 } from './home/credential.ts'
import { synthetic, syntheticSources } from './home/synthetic.ts'
import { sample } from './home/synthetic-letters.ts'

const ticket = () => ({
  agent: 'codex' as const, reportId: crypto.randomUUID(), taskId: crypto.randomUUID(), version: 3,
  tokenVersion: 2, expiresAt: new Date(Date.now() + 120000).toISOString(), submissionToken: 'ctl1_' + randomToken(),
})
const read = (path: string) => readFileSync(path, 'utf8')

test('one canonical spec in the verified Skill, isolated prompts, generation and credential contracts', async () => {
  const skill = read('public/skill.md')
  const spec = read('public/collector/spec.md').trimEnd().replace(/^#/gm, '##')
  assert.equal(await sha256(skill), skillDigest)
  assert.equal(skill.split(spec).length, 2)
  assert.equal(await sha256(read('public/collector/wrapped.mjs')), collectorDigest)
  assert.equal(await sha256(read('shared/wrapped/report-v1.schema.json')), 'c44822e88a1ac26c42e14fd14265808e6c0f539679eaed5624f329d63c5f0030')
  for (const phrase of ['AI year-end letters', 'Letter output contract', 'With little or no memory',
    '200 Unicode code points', 'Never impersonate', 'Agent Mode', 'Script Mode']) assert.ok(skill.includes(phrase))
  assert.doesNotMatch(skill, /\/api\/|Authorization:|X-Letter-Confirmed|ct[wl]1_[a-f0-9]{64}|submitLetter/)
  assert.deepEqual(letterProducts, products)
  const t = ticket()
  const report = createTaskPrompt('codex', { ...t, year: 2026, submissionToken: 'ctw1_' + randomToken() })
  const letter = createLetterPrompt(t)
  for (const value of [wrappedOrigin + '/skill.md', skillDigest, 'Skill v' + skillVersion]) {
    assert.ok(letter.includes(value) && report.includes(value))
  }
  assert.match(report, /Letter Prompts/)
  assert.match(report, /X-Letter-Confirmed/)
  assert.doesNotMatch(report, /ctl1_|\/letter-tasks\//)
  assert.doesNotMatch(letter, /ctw1_|\/report-tasks\/|wrapped\.mjs|submitApproved/)
  assert.ok(letter.includes(t.reportId) && letter.includes(t.taskId) && letter.includes(t.expiresAt))
  assert.ok(letter.includes('Report version: 3') && letter.includes('Credential generation: 2'))
  assert.throws(() => createTaskPrompt('codex', { ...t, year: 2026 }))
  for (const invalid of [{ version: 0 }, { tokenVersion: 1.5 }, { taskId: 'other' }, { reportId: 'bad' },
    { submissionToken: 'ctw1_' + randomToken() }, { expiresAt: '2001-01-01' }, { expiresAt: 'bad' }, { agent: 'all' }]) {
    assert.throws(() => createLetterPrompt({ ...t, ...invalid } as typeof t))
  }
})

// Invoke the exact one-shot request from the resulting prompt. Network is replaced at the fetch boundary.
function client(prompt: string, transport: typeof fetch, now = Date.now()) {
  const code = prompt.match(/^\x60{3}js\n([\s\S]+?)\n\x60{3}$/m)![1]!
  const submit = runInNewContext(code + '\nsubmitLetter', {
    crypto, TextDecoder, Uint8Array, AbortSignal, fetch: transport, Date: { now: () => now, parse: Date.parse },
  })
  const token = prompt.match(/ctl1_[a-f0-9]{64}/g)
  assert.equal(token?.length, 1)
  return async (letter: ReturnType<typeof sample>, approval: unknown = true, author: string = letter.agent,
    credential = token![0], reviewed = JSON.stringify(letter)) =>
    submit(Buffer.from(JSON.stringify(letter)), await sha256(reviewed), approval, author, credential)
}

test('review, authorship, size, expiry, language and privacy gates precede any transport', async () => {
  let calls = 0
  const transport = async () => { calls++; return Response.json({}) }
  const prompt = createLetterPrompt(ticket())
  const send = client(prompt, transport)
  const valid = sample('codex')
  for (const answer of [false, null, 'edit', 'regenerate', 'skip', 'yes']) assert.equal(await send(valid, answer), 'DECLINED')
  for (const author of ['grok', 'unknown', 'all', '']) assert.equal(await send(valid, true, author), 'WRONG_AGENT')
  assert.equal(await send(sample('claude'), true, 'codex'), 'INVALID_LETTER')
  assert.equal(await send(valid, true, 'codex', 'ctw1_' + randomToken()), 'INVALID_TOKEN')
  assert.equal(await send(valid, true, 'codex', undefined, '{}'), 'CHANGED')
  assert.equal(await client(prompt, transport, Date.now() + 150000)(valid), 'EXPIRED')
  assert.equal(await send({ ...valid, outlook: '文'.repeat(1500) }), 'INVALID_SIZE')
  for (const change of [{ language: 'en_US' }, { memory: 'private' }, { outlook: valid.retrospective },
    ...['短句。第三句。', '星'.repeat(201), ' ', 'a\nb', 'https://example.com', 'project: name', 'sk_test_example',
      '/private/path', 'a\u200bb', 'API key', '2027'].map(outlook => ({ outlook }))]) {
    assert.equal(parseLetter({ ...valid, ...change }), null)
    assert.equal(await send({ ...valid, ...change }), 'INVALID_LETTER')
  }
  assert.equal(calls, 0)
})

async function setup(t: TestContext) {
  const f = await fixture(t)
  const db = f.env.WRAPPED_DB
  const orm = drizzle(db)
  const owner = ref<string | null>('letter-test')
  const scope = effectScope()
  t.after(() => scope.stop())
  const ui = scope.run(() => useLetterPrompt(owner))!
  const requests: string[] = []
  const published = async (product: Product = 'codex') => {
    const task = await createTask(orm, owner.value!, product, undefined,
      f.sql.prepare('SELECT id FROM reports WHERE clerk_user_id=? AND agent=?').get(owner.value!, product)?.id as string | undefined)
    const response = await upload(new Request(wrappedOrigin + '/api/report-tasks/' + task.taskId + '/submit', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + task.submissionToken },
      body: JSON.stringify(synthetic([...syntheticSources[product]], 2, false, 5)),
    }), f.env, task.taskId)
    assert.equal(response.status, 202)
    await f.deliver([f.messages.pop()!])
    ui.reportTaskId.value = task.taskId
    return task
  }
  const transport = async (path: string, init: RequestInit) => {
    requests.push(path)
    assert.equal(init.credentials, 'same-origin')
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    const [, , service, id, action] = path.split('/')
    const body = init.body ? JSON.parse(String(init.body)) : null
    assert.equal(init.method, body ? 'POST' : 'GET')
    const user = owner.value!
    const data = service === 'report-tasks' ? await getTask(orm, user, id!)
      : action === 'letters' ? await collection(db, user, id!)
        : action === 'letter-tasks' ? await createLetterTask(db, user, id!, body.version, body.agent)
          : await renewLetterTask(db, user, id!, body.tokenVersion, action === 'replace' ? 'replace' : 'renew')
    if (!data || 'error' in data) return Response.json({}, { status: 409 })
    return Response.json({ success: true, data }, { status: 'reused' in data && !data.reused ? 201 : 200 })
  }
  t.mock.method(globalThis, 'fetch', transport)
  const send = (prompt: string) => client(prompt, async (path, init) => {
    const id = prompt.match(/Letter task ID: ([a-f0-9-]+)/)![1]!
    assert.equal(path, wrappedOrigin + '/api/letter-tasks/' + id + '/submit')
    assert.equal(init?.credentials, 'omit')
    assert.equal(init?.redirect, 'error')
    const request = new Request(path, init)
    assert.equal(request.headers.get('X-Letter-Confirmed'), 'true')
    assert.equal(request.headers.get('cookie'), null)
    return uploadLetter(request, f.env, id)
  })
  const slot = (agent: Product) => ui.current.value!.slots.find(row => row.agent === agent)!
  return { ...f, db, owner, ui, published, requests, send, slot }
}

test('four reports → four individual prompts → actual upload handlers → queue → private identical text', async (t) => {
  const { ui, published, slot, send, db, messages, deliver, requests } = await setup(t)
  const used = new Set<string>()
  for (const product of products) {
    const report = await published(product)
    await ui.load()
    assert.deepEqual(ui.current.value!.slots.map(row => row.agent), [product])
    const saved = await getReportBody(db, 'letter-test', report.reportId, ui.current.value!.version, report.taskId)
    assert.ok(saved)
    const data = toPersonalLetterData(saved.report)
    const row = slot(product)
    assert.equal(row.taskId, null)
    const first = ui.prepare(row, 'create')
    assert.equal(await ui.prepare(row, 'create'), undefined)
    const prompt = (await first)!
    assert.ok(prompt && prompt === ui.text.value && prompt.includes('Author product: ' + product))
    const token = prompt.match(/ctl1_[a-f0-9]{64}/)![0]
    assert.ok(!used.has(token) && !prompt.includes(report.submissionToken!))
    used.add(token)
    const draft = sample(product)
    const input = { ...draft, outlook: '愿你的星图项目在新的一年里找到更多同行者。' }
    const post = send(prompt)
    assert.equal(await post(input, true, product, token, JSON.stringify(draft)), 'CHANGED')
    assert.equal(await post(input, false), 'DECLINED')
    assert.equal(messages.length, 0)
    assert.equal(await post(input), 'queued')
    assert.equal(await post(input), 'queued')
    assert.equal(messages.length, 1)
    assert.ok(!messages[0]!.includes(token))
    await deliver([messages.pop()!])
    assert.equal(await post(input), 'received')
    const current = await collection(db, 'letter-test', report.reportId)
    assert.equal(current!.received, 1)
    const { agent, ...body } = input
    assert.deepEqual(current!.slots.find(s => s.agent === agent)!.letter, body)
    const view = readLetters(current!, saved, data)
    assert.equal(view.letters.length, 1)
    assert.deepEqual(view.letters.at(-1), {
      agent, language: body.language, date: data.through, message: body.retrospective + '\n' + body.outlook,
    })
    await ui.load()
    assert.ok(!JSON.stringify(ui.current.value).includes(input.outlook))
    assert.equal(ui.text.value, '')
  }
  const before = requests.length
  assert.equal(await ui.prepare(slot('grok'), 'replace'), undefined)
  assert.equal(requests.length, before)
})

test('owner-only deliberate rotation, stale task rejection and no automatic replacement', async (t) => {
  const { ui, published, slot, send, owner, requests } = await setup(t)
  const first = await published()
  await ui.load()
  assert.deepEqual(ui.current.value!.slots.map(row => row.agent), ['codex'])
  const a = (await ui.prepare(slot('codex'), 'create'))!
  await ui.load()
  const b = (await ui.prepare(slot('codex'), 'reissue'))!
  assert.ok(b.includes('Credential generation: 2'))
  assert.equal((await send(a)(sample('codex')))[0], 401)
  await published()
  assert.equal((await send(b)(sample('codex')))[0], 401)
  ui.reportTaskId.value = first.taskId
  await ui.load()
  assert.ok(ui.notice.value && !ui.current.value)
  await published('grok')
  await ui.load()
  const pending = ui.prepare(slot('grok'), 'create')
  owner.value = null
  assert.equal(await pending, undefined)
  assert.equal(ui.text.value, '')
  assert.equal(ui.reportTaskId.value, '')
  assert.ok(!requests.some(url => url.endsWith('/replace')))
})

test('unknown dispatch preserves the original on reissue, explicit replacement fences old delivery', async (t) => {
  const { ui, published, slot, send, queue, sql, messages, deliver, db } = await setup(t)
  const task = await published()
  await ui.load()
  const original = (await ui.prepare(slot('codex'), 'create'))!
  const dispatch = queue.send
  queue.send = async (body) => { await dispatch(body); throw new Error('ambiguous') }
  assert.equal((await send(original)(sample('codex')))[0], 503)
  queue.send = dispatch
  sql.exec('UPDATE letter_tasks SET dispatch_until=0')
  await ui.load()
  const retry = (await ui.prepare(slot('codex'), 'reissue'))!
  assert.ok(retry.includes('identical original'))
  await ui.load()
  const replacement = (await ui.prepare(slot('codex'), 'replace'))!
  await deliver([messages.shift()!])
  assert.equal((await collection(db, 'letter-test', task.reportId))!.received, 0)
  assert.equal(await send(replacement)({ ...sample('codex'), outlook: '愿你在2027年写出属于自己的故事。' }), 'queued')
  await deliver([messages.shift()!])
  assert.equal((await collection(db, 'letter-test', task.reportId))!.received, 1)
})

test('untrusted or reused responses cannot mint a prompt, skip does no writes', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const ui = scope.run(() => useLetterPrompt(ref('example')))!
  const meta = ticket()
  const id = crypto.randomUUID()
  const slots = [{ agent: 'codex', taskId: null, status: 'awaiting_letter', tokenVersion: null,
    canReplace: false, recoverable: false, letter: null }]
  let mutations = 0
  let status = 'queued'
  let response = { ...meta, tokenVersion: 1, status: 'awaiting_letter', reused: true }
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    const data = path.endsWith(id)
      ? { taskId: id, reportId: meta.reportId, agent: 'codex', year: 2026, version: 3, isCurrent: true, status }
      : path.endsWith('/letters') ? { year: 2026, version: 3, reportId: meta.reportId, slots, expected: 1 } : response
    if (init.method === 'POST') mutations++
    return Response.json({ success: true, data }, { status: init.method === 'POST' && !response.reused ? 201 : 200 })
  })
  ui.reportTaskId.value = id
  await ui.load()
  assert.ok(ui.notice.value)
  status = 'ready'
  await ui.load()
  ui.reset()
  assert.equal(mutations, 0)
  for (const change of [{}, { reused: false, version: 4 }, { reused: false, reportId: crypto.randomUUID() },
    { reused: false, agent: 'grok' }, { reused: false, submissionToken: 'ctw1_' + randomToken() }]) {
    response = { ...meta, tokenVersion: 1, status: 'awaiting_letter', reused: false, ...change } as typeof response
    if (!Object.keys(change).length) response.reused = true
    await ui.load()
    assert.equal(await ui.prepare(ui.current.value!.slots[0]!, 'create'), undefined)
    assert.equal(ui.text.value, '')
    assert.ok(ui.notice.value)
  }
  assert.equal(mutations, 5)
})
