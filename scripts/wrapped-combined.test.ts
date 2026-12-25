import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { readFileSync } from 'node:fs'
import { createTaskPrompt, createWrappedPrompt, wrappedOrigin } from '../app/constants/prompt.ts'
import { validateReport } from '../shared/wrapped/consistency.ts'
import { fixture } from './home/test-fixture.ts'
import { synthetic, syntheticSources } from './home/synthetic.ts'
import { sample } from './home/synthetic-letters.ts'
import { upload } from './home/upload.ts'
import { collection, createLetterTask } from './home/letters/owner.ts'
import { getReportBody } from './home/server/services/report-body.ts'

type Fixture = Awaited<ReturnType<typeof fixture>>
const report = synthetic(1, 3, false, 30)
const letter = sample('codex')
const changed = { ...letter, outlook: '愿你在2027年拥有更多时间。' }
function send(f: Fixture, input: unknown, confirmed = true, task: Pick<Fixture, 'id' | 'token'> = f) {
  return upload(new Request('https://example.org/', {
    method: 'POST', body: JSON.stringify(input),
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + task.token,
      ...confirmed ? { 'X-Letter-Confirmed': 'true' } : {} },
  }), f.env, task.id)
}

test('only explicit consent, strict V1, matching author and exact letter contract admit a combined delivery', async (t) => {
  const f = await fixture(t)
  assert.equal((await send(f, { report, letter }, false)).status, 400)
  assert.equal((await send(f, { report, letter: sample('grok') })).status, 403)
  for (const invalid of [null, {}, changed.outlook, { ...letter, prompt: 'no' }, { ...letter, outlook: 'a'.repeat(201) },
    { ...letter, outlook: 'See https://example.org' }, { ...letter, retrospective: letter.outlook }]) {
    assert.equal((await send(f, { report, letter: invalid })).status, 422)
  }
  assert.equal((await send(f, { report, letter, extra: true })).status, 422)
  assert.equal((await send(f, { report: { ...report, prompt: 'private' }, letter })).status, 422)
  assert.equal((await send(f, { report, letter: '字'.repeat(40000) })).status, 413)
  assert.equal(f.status(), 'awaiting_upload')
  assert.equal(f.messages.length, 0)
  assert.equal(f.sql.prepare('SELECT * FROM report_submissions').get(), undefined)
})

test('combined admission binds the letter through retries, tampering, rollback and duplicate delivery', async (t) => {
  const f = await fixture(t)
  const sendOriginal = () => send(f, { report, letter })
  const original = f.queue.send
  f.queue.send = async () => { throw new Error('send failed') }
  assert.equal((await sendOriginal()).status, 503)
  f.queue.send = original
  f.sql.exec('UPDATE report_submissions SET dispatch_until=0')
  assert.equal((await send(f, { report, letter: changed })).status, 409)
  assert.equal((await f.post(JSON.stringify(report))).status, 409)
  assert.equal((await sendOriginal()).status, 202)
  assert.equal(f.messages.length, 1)
  const msg = JSON.parse(f.messages[0]!)
  assert.deepEqual(await f.deliver([JSON.stringify({ ...msg, letter: changed }), JSON.stringify({ ...msg, letter: undefined })]), ['retry30', 'retry30'])
  f.sql.exec("CREATE TRIGGER fail_letter BEFORE INSERT ON report_letters BEGIN SELECT RAISE(ABORT,'rollback'); END")
  assert.deepEqual(await f.deliver(), ['retry30'])
  assert.equal(f.sql.prepare('SELECT report_json FROM report_submissions').get()?.report_json, null)
  assert.equal(f.sql.prepare('SELECT current_version FROM reports').get()?.current_version, null)
  assert.equal(f.sql.prepare('SELECT * FROM letter_tasks').get(), undefined)
  f.sql.exec('DROP TRIGGER fail_letter')
  assert.deepEqual(await f.deliver([...f.messages, ...f.messages]), ['ack', 'ack'])
  assert.equal(f.status(), 'ready')
  assert.equal((await sendOriginal()).status, 202)
  assert.equal((await send(f, { report, letter: changed })).status, 409)
  assert.equal(f.messages.length, 1)
  const db = f.env.WRAPPED_DB
  assert.equal(await collection(db, 'other', 'annual'), null)
  assert.equal((await collection(db, 'owner', 'annual'))?.received, 1)
  assert.deepEqual(await createLetterTask(db, 'owner', 'annual', 1, 'codex'), { error: 'ALREADY_RECEIVED' })
  assert.ok(await getReportBody(db, 'owner', 'annual', 1, f.id))
})

test('combined deliveries and late retries save each draft to its own version and leave a later stats-only slot free', async (t) => {
  const f = await fixture(t)
  await send(f, { report, letter })
  await f.deliver()
  const second = await f.task('codex')
  await send(f, { report, letter: changed }, true, second)
  assert.deepEqual(await f.deliver([...f.messages].reverse()), ['ack', 'ack'])
  const db = f.env.WRAPPED_DB
  assert.equal((await collection(db, 'owner', 'annual'))?.slots[0]?.letter?.outlook, changed.outlook)
  assert.equal((await collection(db, 'owner', 'annual', { version: 1, taskId: f.id }))?.slots[0]?.letter?.outlook, letter.outlook)
  const next = await f.task('codex')
  assert.equal((await next.post(JSON.stringify(report))).status, 202)
  assert.equal((await send(f, { report, letter }, true, next)).status, 409)
  await f.deliver()
  const current = await collection(db, 'owner', 'annual')
  assert.equal(current?.received, 0)
  assert.ok((await createLetterTask(db, 'owner', 'annual', current!.version, 'codex')).submissionToken)
})

test('actual Full and Upload Only review helpers freeze both inputs and require explicit combined approval', async (t) => {
  const skill = readFileSync('public/skill.md', 'utf8')
  const extract = (text: string) => text.match(/^\x60{3}js\n([\s\S]+?)\n\x60{3}$/m)![1]!
  for (const agent of ['codex', 'grok'] as const) {
    const f = await fixture(t, 7, agent)
    const ticket = { agent, year: 2026, taskId: f.id, expiresAt: new Date(Date.now() + 60000).toISOString(), submissionToken: f.token }
    const short = createTaskPrompt(agent, ticket, 'upload')
    assert.match(short, /Review stats and both sentences together/)
    assert.doesNotMatch(createWrappedPrompt(wrappedOrigin, agent), /X-Letter-Confirmed|Submission credential/)
    const code = extract(createTaskPrompt(agent, ticket))
    assert.ok(code.includes(extract(skill)))
    let calls = 0
    const client = runInNewContext(code + '\n({reviewReport, reviewLetter, submitApproved})', {
      JSON, crypto, Uint8Array, TextDecoder, TextEncoder, AbortSignal, fetch: (url: string, init: RequestInit) => {
        calls++
        const request = new Request(url, init)
        assert.equal(request.headers.get('X-Letter-Confirmed'), 'true')
        return upload(request, f.env, f.id)
      },
    })
    const data = synthetic([...syntheticSources[agent]], 3, false, 30)
    const bytes = Buffer.from(JSON.stringify(data))
    const validate = (r: unknown) => validateReport(r).ok
    const { hash } = await client.reviewReport(bytes, 'Script Mode', validate)
    const text = Buffer.from(JSON.stringify(sample(agent)))
    const review = await client.reviewLetter(text, agent)
    const draft = { bytes: text, hash: review.hash, author: agent }
    const submit = (choice: unknown, input = draft) => client.submitApproved(bytes, hash, choice, f.token, validate, input)
    for (const choice of [true, false, 'edit', 'skip', undefined]) assert.equal(await submit(choice), 'DECLINED')
    assert.equal(await submit('both', { ...draft, author: 'other' }), 'WRONG_AGENT')
    assert.equal(await submit('both', { ...draft, hash }), 'CHANGED')
    assert.equal(calls, 0)
    assert.equal(await submit('both'), 'queued')
    assert.equal(calls, 1)
    assert.deepEqual(await f.deliver(), ['ack'])
    assert.equal(f.status(), 'ready')
    assert.equal((await collection(f.env.WRAPPED_DB, 'owner', 'annual'))?.received, 1)
  }
})
