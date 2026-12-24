import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { collection, createLetterTask, renewLetterTask } from './home/letters/owner.ts'
import { issueLetter, products, type Product } from './home/letters/scope.ts'
import { parseLetter } from './home/letters/content.ts'
import { uploadLetter } from './home/letters/upload.ts'
import { sample } from './home/synthetic-letters.ts'
import { drizzle } from 'drizzle-orm/d1'
import { createTask } from './home/server/services/report-tasks.ts'
import { upload } from './home/upload.ts'
import { synthetic, syntheticSources } from './home/synthetic.ts'
import { fixture } from './home/test-fixture.ts'

async function ready(t: TestContext) {
  const f = await fixture(t)
  const stats = f
  assert.equal((await stats.post(JSON.stringify(synthetic(1, 2, false, 30)))).status, 202)
  assert.deepEqual(await f.deliver(), ['ack'])
  f.messages.length = 0
  const db = f.env.WRAPPED_DB
  const status = () => collection(db, 'owner', 'annual')
  const create = (agent: Product) => createLetterTask(db, 'owner', 'annual', 1, agent)
  function post(task: { taskId?: string, submissionToken?: string }, input: unknown, confirm = true) {
    const id = task.taskId!
    return uploadLetter(new Request('https://example.org/api/letter-tasks/' + id + '/submit', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + task.submissionToken,
        'X-Letter-Confirmed': String(confirm) },
      body: typeof input === 'string' ? input : JSON.stringify(input),
    }), f.env, id)
  }
  async function addProduct(product: Product) {
    const task = await createTask(drizzle(db), 'owner', product)
    const reply = await upload(new Request('https://example.org', {
      method: 'POST', headers: { Authorization: 'Bearer ' + task.submissionToken, 'Content-Type': 'application/json' },
      body: JSON.stringify(synthetic([...syntheticSources[product]], 2, false, 1)),
    }), f.env, task.taskId)
    assert.equal(reply.status, 202)
    assert.deepEqual(await f.deliver([f.messages.pop()!]), ['ack'])
    const report = () => collection(db, 'owner', task.reportId)
    const current = await report()
    assert.deepEqual(current?.slots.map(s => s.agent), [product])
    return { status: report, create: () => createLetterTask(db, 'owner', task.reportId, current!.version, product) }
  }
  return { ...f, db, stats, status, create, post, addProduct }
}

test('single slot, private collection, token isolation, ownership and explicit confirmation', async (t) => {
  const { db, create, status, post, stats, deliver, messages } = await ready(t)
  assert.equal((await status())?.expected, 1)
  assert.equal((await create('grok')).error, 'AGENT_NOT_INCLUDED')
  assert.equal(await collection(db, 'another', 'annual'), null)
  assert.equal((await createLetterTask(db, 'another', 'annual', 1, 'codex')).error, 'NOT_FOUND')
  assert.equal((await createLetterTask(db, 'owner', 'other', 1, 'codex')).error, 'NOT_FOUND')
  assert.equal((await createLetterTask(db, 'owner', 'annual', 2, 'codex')).error, 'VERSION_CONFLICT')
  const [a, b] = await Promise.all([create('codex'), create('codex')])
  const task = a.submissionToken ? a : b
  assert.equal(a.taskId, b.taskId)
  assert.equal([a, b].filter(x => x.submissionToken).length, 1)
  assert.equal((await renewLetterTask(db, 'another', task.taskId!, 1)).error, 'NOT_FOUND')
  const letter = sample('codex')
  assert.equal((await post(task, letter, false)).status, 400)
  assert.equal((await post({ ...task, submissionToken: stats.token }, letter)).status, 401)
  assert.equal((await stats.post('{}', task.submissionToken)).status, 401)
  assert.equal((await post(task, sample('claude'))).status, 403)
  assert.equal((await post(task, '字'.repeat(1500))).status, 413)
  assert.equal((await post(task, { ...letter, extra: 'private' })).status, 422)
  assert.equal(messages.length, 0)
  assert.equal((await post(task, letter)).status, 202)
  assert.deepEqual(await deliver(), ['ack'])
  assert.equal((await status())?.received, 1)
  assert.equal((await create('codex')).error, 'ALREADY_RECEIVED')
  assert.equal((await renewLetterTask(db, 'owner', task.taskId!, 1)).error, 'TASK_CONFLICT')
})

test('four products, merged CLI and IDE, partial collection, duplicates and no replacement', async (t) => {
  const { create, post, status, messages, sql, deliver, addProduct } = await ready(t)
  const tasks = [await create('codex')]
  for (const product of products.filter(p => p !== 'codex')) tasks.push(await (await addProduct(product)).create())
  assert.equal((await status())?.expected, 1)
  assert.equal((await status())?.received, 0)
  const first = tasks[0]!
  const letter = sample('codex')
  assert.equal((await post({ ...first, submissionToken: tasks[1]!.submissionToken }, letter)).status, 401)
  const attempts = await Promise.all([post(first, letter), post(first, letter)])
  assert.ok(attempts.some(r => r.status === 202))
  assert.equal(messages.length, 1)
  assert.ok(!messages[0]!.includes('ctl1_') && !messages[0]!.includes('owner'))
  assert.equal((await status())?.slots[0]?.status, 'queued')
  assert.deepEqual(await deliver([...messages, ...messages]), ['ack', 'ack'])
  assert.equal((await status())?.received, 1)
  assert.equal((await post(first, letter)).status, 202)
  assert.equal((await post(first, { ...letter, outlook: '祝你一路顺利。' })).status, 409)
  for (const item of tasks.slice(1)) assert.equal((await post(item, sample(item.agent!))).status, 202)
  assert.equal(messages.length, 4)
  await deliver()
  const result = await status()
  assert.equal(result?.received, 1)
  assert.ok(!/ctl1_|submissionToken|digest|tokenHash/.test(JSON.stringify(result)))
  for (const slot of result!.slots) assert.deepEqual({ agent: slot.agent, ...slot.letter }, sample(slot.agent))
  assert.equal(sql.prepare('SELECT count(*) n FROM report_letters').get()?.n, 4)
})

test('expiry, concurrent reissue and version change fence stale tokens and messages', async (t) => {
  const { sql, db, create, post, status, deliver, task, messages } = await ready(t)
  const old = await create('codex')
  const expired = await issueLetter({ id: old.taskId!, clerkUserId: 'owner', year: 2026,
    reportId: 'annual', version: 1, agent: 'codex', tokenVersion: 1 }, Date.now() - 3600000)
  sql.prepare('UPDATE letter_tasks SET token_hash=?,created_at=1,expires_at=?').run(expired.hash, expired.expiresAt)
  const denied = await post({ ...old, submissionToken: expired.token }, sample('codex'))
  assert.equal(denied.status, 401)
  assert.equal((await denied.json()).code, 'TOKEN_EXPIRED')
  const results = await Promise.all([1, 1].map(v => renewLetterTask(db, 'owner', old.taskId!, v)))
  const renewed = results.find(x => x.submissionToken)!
  assert.equal(results.filter(x => x.submissionToken).length, 1)
  assert.equal((await post(old, sample('codex'))).status, 401)
  assert.equal((await post(renewed, sample('codex'))).status, 202)
  const next = await task('codex')
  await next.post(JSON.stringify(synthetic(1, 3, false, 30)))
  assert.deepEqual(await deliver([messages[1]!]), ['ack'])
  assert.equal((await status())?.version, 2)
  assert.deepEqual(await deliver([messages[0]!], 4), ['retry30'])
  assert.equal((await post(renewed, sample('codex'))).status, 401)
  assert.equal((await status())?.received, 0)
  assert.equal(sql.prepare('SELECT status FROM reports').get()?.status, 'ready')
})

test('send loss, D1 rollback, independent batch retries and failed letter recovery leave the report intact', async (t) => {
  const { sql, db, create, post, status, queue, messages, deliver, addProduct } = await ready(t)
  const before = sql.prepare('SELECT * FROM reports').get()
  const claude = await addProduct('claude')
  const first = await claude.create()
  const send = queue.send
  queue.send = async () => { throw new Error() }
  assert.equal((await post(first, sample('claude'))).status, 503)
  sql.exec('UPDATE letter_tasks SET dispatch_until=0')
  queue.send = send
  assert.equal((await post(first, sample('claude'))).status, 202)
  await post(await create('codex'), sample('codex'))
  sql.exec("CREATE TRIGGER fault BEFORE UPDATE ON letter_tasks WHEN NEW.agent='claude' AND NEW.status='received' BEGIN SELECT RAISE(ABORT,'temporary'); END")
  assert.deepEqual(await deliver(), ['retry30', 'ack'])
  assert.equal((await claude.status())?.slots[0]?.status, 'processing')
  assert.equal(sql.prepare('SELECT count(*) n FROM report_letters').get()?.n, 1)
  assert.deepEqual(await deliver([messages[0]!], 4), ['retry30'])
  assert.equal((await claude.status())?.slots[0]?.status, 'failed')
  assert.deepEqual(sql.prepare('SELECT * FROM reports').get(), before)
  sql.exec('DROP TRIGGER fault')
  const renewed = await renewLetterTask(db, 'owner', first.taskId!, 1)
  await post(renewed, sample('claude'))
  assert.deepEqual(await deliver([messages[0]!, messages[2]!], 4), ['ack', 'ack'])
  assert.equal((await status())?.received, 1)
  assert.equal((await claude.status())?.received, 1)
})

test('closed final prose, Unicode code points and one sentence per field', () => {
  const body = sample('codex')
  assert.ok(parseLetter({ ...body, outlook: '愿' + '🌟'.repeat(199) }))
  for (const outlook of ['愿' + '🌟'.repeat(200), '第一句。第二句。', 'Hello! And more.', '   ', 'User: hello',
    'Project: hidden', '请看 /Users/test', 'run foo()', 'hello\nworld', 'API_KEY=private', 'sk-testSecret',
    'a@example.org', 'see https://example.org', '查看 memory.md', 'hello\u0000there', 'text\ud800']) {
    assert.equal(parseLetter({ ...body, outlook }), null)
  }
  assert.equal(parseLetter({ ...body, language: 'invalid_language' }), null)
  assert.equal(parseLetter({ ...body, agent: 'all' }), null)
  assert.equal(parseLetter(JSON.parse(JSON.stringify(body).replace('{', '{"__proto__":{},'))), null)
})
