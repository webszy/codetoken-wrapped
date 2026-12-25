import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import Ajv from 'ajv'
import { createTaskPrompt, createWrappedPrompt, wrappedOrigin } from '../app/constants/prompt.ts'
import { schemaDigest, specDigest } from '../app/constants/collection-integrity.ts'
import { validateReport } from '../shared/wrapped/consistency.ts'
import type { WrappedReportV1 } from '../shared/wrapped/schema.ts'
import { collectReport } from './collector/report.ts'
import type { Choice } from './collector/dispatch.ts'
import { at, cutoff, detail, fixture, meta, secret, usage } from './collector/testing.ts'
import { fixture as worker } from './home/test-fixture.ts'
import { upload } from './home/upload.ts'
import { normalize } from './home/submission.ts'

const hash = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const spec = await readFile('public/collector/spec.md', 'utf8')
const schema = await readFile('public/collector/report-v1.schema.json', 'utf8')
const check = new Ajv({ format: 'full', ownProperties: true }).compile(JSON.parse(schema))
const blocks = [...spec.matchAll(/^\x60{3}json\n(.+)\n\x60{3}$/gm)].map(match => JSON.parse(match[1]!))

test('the public contract is pinned, matches V1 and keeps unauthenticated prompts local', async () => {
  assert.equal(hash(schema), schemaDigest)
  assert.equal(hash(spec), specDigest)
  assert.equal(schema, await readFile('shared/wrapped/report-v1.schema.json', 'utf8'))
  assert.equal(blocks.length, 8)
  const preview = createWrappedPrompt(wrappedOrigin, 'codex')
  for (const value of [schemaDigest, specDigest, '/collector/spec.md', '/collector/report-v1.schema.json',
    'never fall back around it', 'Do not combine modes', 'Do not upload anything']) assert.ok(preview.includes(value))
  assert.doesNotMatch(preview, /submitApproved|Authorization|ctw1_|\/submit|\/api\//)
})

// Only the harness uses Node. Run the independent program in an isolated process
// without PATH executables, user site packages, home overrides or JS helpers.
const python = spawnSync('python3', ['-I', '-S', '-c', 'import sys;print(sys.executable)'], { encoding: 'utf8' }).stdout?.trim()
async function agentMode(home: string, choice: Choice, zone = 'UTC') {
  assert.ok(python, 'The independent conformance test needs Python 3.9+')
  await copyFile('scripts/fixtures/wrapped/agent-mode.py', join(home, 'local.py'))
  await copyFile('public/collector/report-v1.schema.json', join(home, 'report-v1.schema.json'))
  return spawnSync(python, ['-I', '-S', 'local.py', choice, zone, cutoff, schemaDigest],
    { cwd: home, env: { PATH: '', HOME: home }, timeout: 5000, encoding: 'utf8' })
}

async function compare(home: string, choice: Choice, timeZone = 'UTC') {
  const official = await collectReport(choice, { home, collectedAt: cutoff, timeZone, year: 2026 })
  const result = await agentMode(home, choice, timeZone)
  assert.equal(result.status, 0, result.stderr)
  assert.ok(!result.stdout.includes(secret) && !result.stdout.includes(home))
  const independent: WrappedReportV1 = JSON.parse(result.stdout)
  for (const report of [official, independent]) {
    assert.ok(check(report))
    assert.ok(validateReport(report).ok)
  }
  const comparable = (report: WrappedReportV1) => JSON.parse(JSON.stringify(report, (key, value) =>
    ['collectorVersion', 'adapterVersion'].includes(key) ? undefined : value))
  assert.deepEqual(comparable(independent), comparable(official))
  return { official, independent }
}

for (const [index, total] of [120, 95, 7, null].entries()) {
  test('public example ' + (index + 1) + ' reproduces the same report without Node', async (t) => {
    const { home, file } = await fixture(t)
    for (const [path, rows] of Object.entries(blocks[2 * index])) {
      assert.match(path, /^\.(codex|claude)\/[a-zA-Z0-9/-]+\.jsonl$/)
      await file(path, rows as unknown[])
    }
    const agent = index === 1 ? 'claude-code' : 'codex'
    const { official, independent } = await compare(home, agent)
    assert.deepEqual(official, blocks[2 * index + 1])
    assert.equal(independent.summary.tokens.totalTokens, total)
    const admitted = await normalize(independent, { agent: index === 1 ? 'claude' : 'codex', year: 2026 })
    assert.equal(admitted.error, total === null ? 'NO_USABLE_DATA' : undefined)
    if (index === 1) {
      assert.deepEqual(independent.summary.tokens, { totalTokens: 95, inputTokens: 85, outputTokens: 10,
        cachedReadTokens: 20, cacheCreationTokens: 5, reasoningTokens: null })
      assert.equal(independent.activity.longestStreak, 1)
      assert.equal(independent.coverage.tokenCoverage.reasoningTokens, 'none')
    }
    if (index === 2) {
      assert.equal(independent.coverage.status, 'partial')
      assert.equal(independent.models[0]!.tokens.totalTokens, 0)
      assert.equal(independent.unattributed.models[0]!.tokens.inputTokens, null)
    }
  })
}

test('all five sources, fingerprinted imports, redaction and single-source scope agree without Node', async (t) => {
  const { home, file } = await fixture(t)
  const response = detail(secret, { model: 'gpt-5', prompt: secret })
  await file('.codex/sessions/rollout-a.jsonl', [meta(secret), response, response])
  await file('.codex/archived_sessions/rollout-b.jsonl', [meta(secret), response])
  await file('.claude/projects/demo/main.jsonl', blocks[2]['.claude/projects/demo/log.jsonl'])
  await file('.grok/sessions/group/g/updates.jsonl', [{
    timestamp: at, params: { sessionId: secret, update: { sessionUpdate: 'turn_completed', prompt_id: secret,
      model: 'grok-4', usage: { inputTokens: 7, outputTokens: 3, totalTokens: 10, modelCalls: 1 } } },
  }])
  // One 36-token response copied between CLI and IDE, both with the same generation time.
  const sec = Date.parse(at) / 1000
  const blob = Buffer.from([10, 27, 34, 15, 16, 10, 24, 20, 32, 1, 40, 5, 72, 5, 80, 15, 90, 1, 114,
    74, 8, 34, 6, 8, ...[0, 7, 14, 21, 28].map((shift, i) => ((sec >>> shift) & 127) | (i === 4 ? 0 : 128))])
  for (const folder of ['antigravity-cli', 'antigravity']) {
    const db = new DatabaseSync(await file('.gemini/' + folder + '/conversations/test.db', ''))
    db.exec('CREATE TABLE gen_metadata(idx INTEGER, data BLOB)')
    db.prepare('INSERT INTO gen_metadata VALUES(?,?)').run(0, blob)
    db.close()
  }
  for (const [choice, total] of [['codex', 120], ['claude-code', 95], ['grok-cli', 10], ['antigravity', 36]] as const) {
    const { independent } = await compare(home, choice, 'Asia/Shanghai')
    assert.equal(independent.summary.tokens.totalTokens, total)
    assert.equal(independent.coverage.agents.length, choice === 'antigravity' ? 2 : 1)
  }
})

test('unknown, invalid and unsupported inputs cannot turn into fabricated report totals', async (t) => {
  const { file, home } = await fixture(t)
  await file('.codex/sessions/rollout-a.unknown', secret)
  const { independent } = await compare(home, 'codex')
  assert.equal(independent.coverage.status, 'unsupported')
  assert.equal(independent.summary.tokens.totalTokens, null)
  await file('.codex/sessions/rollout-b.jsonl', [meta('s'), detail(secret, { usage: { ...usage(), total_tokens: 99 } })])
  const result = await agentMode(home, 'codex')
  assert.notEqual(result.status, 0)
  assert.equal(result.stdout, '')
  assert.ok(!result.stderr.includes(secret))
})

test('the exact outer prompt gates transport, posts only approved bytes and persists once through the consumer', async (t) => {
  const { file, home } = await fixture(t)
  await file('.codex/sessions/rollout-a.jsonl', [meta(secret), detail(secret, { model: 'gpt-5', content: secret })])
  const { independent, official } = await compare(home, 'codex')
  for (const report of [independent, official]) {
    const f = await worker(t)
    const prompt = createTaskPrompt('codex', { taskId: f.id, submissionToken: f.token, agent: 'codex', year: 2026,
      expiresAt: new Date(Date.now() + 60000).toISOString() })
    const code = prompt.match(/^\x60{3}js\n([\s\S]+?)\n\x60{3}$/m)![1]!
    let calls = 0
    const transport = async (url: string, options: RequestInit) => {
      calls++
      assert.equal(url, wrappedOrigin + '/api/report-tasks/' + f.id + '/submit')
      assert.equal(options.redirect, 'error')
      assert.equal(options.credentials, 'omit')
      assert.equal(options.cache, 'no-store')
      const request = new Request(url, options)
      assert.ok(request.headers.get('authorization') === 'Bearer ' + f.token)
      assert.equal(request.headers.get('cookie'), null)
      const json = await request.clone().text()
      assert.ok(!json.includes(secret) && !json.includes(f.token))
      assert.equal(json, JSON.stringify(report))
      return upload(request, f.env, f.id)
    }
    let now = Date.now()
    const { submitApproved: submit, reviewReport } = runInNewContext(code + '\n({submitApproved,reviewReport})', {
      // Use the validator's JSON realm. V1 rejects objects with foreign prototypes.
      JSON, crypto, TextDecoder, Uint8Array, AbortSignal, fetch: transport, Date: { now: () => now, parse: Date.parse },
    })
    const bytes = Buffer.from(JSON.stringify(report))
    const mode = report === independent ? 'Agent Mode' : 'Script Mode'
    const review = await reviewReport(bytes, mode, (r: unknown) => validateReport(r).ok)
    const digest = review.hash
    assert.equal(digest, hash(bytes))
    assert.equal(review.tokens.totalTokens, report.summary.tokens.totalTokens)
    assert.equal(review.tokens.cachedReadTokens, report.summary.tokens.cachedReadTokens ?? 'Unknown')
    assert.equal(review.bytes, bytes.byteLength)
    assert.equal(review.timeZone, report.metadata.timeZone)
    assert.equal(review.activeDays, report.activity.activeDays)
    assert.equal(review.longestStreak, report.activity.longestStreak)
    assert.equal(review.endpoint, wrappedOrigin + '/api/report-tasks/' + f.id + '/submit')
    assert.equal(review.mode, mode)
    assert.equal(calls, 0)
    const run = (body = bytes, approved = true, pin = digest) =>
      submit(body, pin, approved, f.token, (r: unknown) => validateReport(r).ok)
    for (const answer of [false, undefined, 'View Full JSON', 'No, Keep It Local']) {
      assert.equal(await submit(bytes, digest, answer, f.token, () => true), 'DECLINED')
    }
    assert.equal(await run(Buffer.alloc(110001)), 'INVALID_SIZE')
    assert.equal(await run(Buffer.from('{}')), 'CHANGED')
    for (const extra of [{ path: secret }, { daily: [] }, { agents: [] }, { selection: { mode: 'auto' } }]) {
      const bad = Buffer.from(JSON.stringify({ ...report, ...extra }))
      assert.match(await run(bad, true, hash(bad)), /^INVALID_(REPORT|SCOPE)$/)
    }
    now += 61000
    assert.equal(await run(), 'EXPIRED')
    assert.equal(calls, 0)
    now = Date.now()
    assert.equal(await run(), 'queued')
    assert.equal(await run(), 'queued')
    assert.equal(f.messages.length, 1)
    assert.ok(!f.messages[0]!.includes(f.token) && !f.messages[0]!.includes(secret))
    assert.ok(Buffer.byteLength(f.messages[0]!) <= 120000)
    await f.deliver()
    assert.equal(f.status(), 'ready')
    assert.equal(await run(), 'ready')
    assert.equal(f.messages.length, 1)
    const stored = f.sql.prepare('SELECT report_json FROM report_submissions WHERE task_id=?').get(f.id)
    assert.deepEqual(JSON.parse(String(stored!.report_json)), report)
  }
})

test('Upload Only reviews the saved file without history and sends exactly the re-approved bytes', async (t) => {
  const skill = await readFile('public/skill.md', 'utf8')
  const collect = createWrappedPrompt(wrappedOrigin, 'codex')
  assert.match(collect, /Collect Only/)
  assert.match(collect, /Stop after Part 1/)
  assert.match(collect, /local file location/)
  assert.ok(collect.includes(hash(skill)))
  const code = skill.match(/^\x60{3}js\n([\s\S]+?)\n\x60{3}$/m)![1]!
  assert.doesNotMatch(code, /fetch|import\s*[({*"]|require|credential|collectReport/)
  const { file, home } = await fixture(t)
  await file('.codex/sessions/rollout-a.jsonl', [meta(secret), detail('r', { model: 'gpt-5' })])
  const { official, independent } = await compare(home, 'codex')
  // A separate empty directory with no collector, history or network capability.
  const saved = await fixture(t)
  const read = () => readFile(join(saved.home, 'report.json'))
  const validate = (r: unknown) => check(r) && validateReport(r).ok
  const f = await worker(t)
  let now = Date.now()
  const ticket = { taskId: f.id, submissionToken: f.token, agent: 'codex' as const, year: 2026,
    expiresAt: new Date(now + 60000).toISOString() }
  const prompt = createTaskPrompt('codex', ticket, 'upload')
  const full = createTaskPrompt('codex', ticket)
  assert.ok(prompt.length < 1100 && prompt.length < full.length / 8)
  assert.ok(full.includes(code) && prompt.includes(hash(skill)))
  assert.match(prompt, /Do not scan history or collect again/)
  assert.match(prompt, /missing or invalid, stop/)
  assert.match(prompt, /explicit approval/)
  assert.doesNotMatch(prompt, /--agent|wrapped\.mjs|```|collectReport|Script Mode|Agent Mode/)
  for (const line of ['Agent: codex', 'Year: 2026', 'Task ID: ' + f.id, 'Submission credential: ' + f.token,
    'Expires at (UTC): ' + ticket.expiresAt, 'Submission endpoint: ' + wrappedOrigin + '/api/report-tasks/' + f.id + '/submit']) {
    assert.ok(prompt.includes(line))
  }
  for (const invalid of [{ year: 2025 }, { agent: 'grok' as const }, { expiresAt: new Date(0).toISOString() },
    { taskId: '../other' }, { submissionToken: 'invalid' }]) {
    assert.throws(() => createTaskPrompt('codex', { ...ticket, ...invalid }, 'upload'))
  }
  const factory = runInNewContext(code + '\nreportReview', {
    JSON, crypto, Uint8Array, TextDecoder, Date: { now: () => now, parse: Date.parse },
  })
  const endpoint = prompt.match(/^Submission endpoint: (.+)$/m)![1]!
  const fields = { agent: 'codex', year: 2026, expiresAt: ticket.expiresAt, endpoint }
  const { reviewFile, approvedFile } = factory(fields)
  const review = () => reviewFile(read, 'Script Mode', validate)
  await assert.rejects(review(), { code: 'ENOENT' })
  await saved.file('report.json', '{')
  await assert.rejects(review())
  await saved.file('report.json', JSON.stringify({ ...official, metadata: { ...official.metadata, year: 2025 } }))
  await assert.rejects(review())
  for (const invalid of ['\uFEFF' + JSON.stringify(official), JSON.stringify(official) + '\n']) {
    await saved.file('report.json', invalid)
    await assert.rejects(review())
  }
  await saved.file('report.json', JSON.stringify(official))
  await assert.rejects(factory({ ...fields, agent: 'claude' }).reviewFile(read, 'Script Mode', validate))
  const first = await review()
  assert.equal(first.tokens.totalTokens, 120)
  assert.equal(first.hash, hash(await read()))
  assert.equal(first.endpoint, endpoint)
  let requests = 0
  const submit = async (pin: string, yes: unknown) => {
    const result = await approvedFile(read, pin, yes, validate)
    if (typeof result === 'string') return result
    requests++
    return upload(new Request(endpoint, { method: 'POST', headers: {
      'Content-Type': 'application/json', Authorization: 'Bearer ' + f.token,
    }, body: result }), f.env, f.id)
  }
  for (const answer of [false, undefined, 'Yes', 'View Full JSON']) assert.equal(await submit(first.hash, answer), 'DECLINED')
  now += 61000
  assert.equal(await submit(first.hash, true), 'EXPIRED')
  now -= 61000
  await saved.file('report.json', JSON.stringify(independent))
  assert.equal(await submit(first.hash, true), 'CHANGED')
  assert.equal(requests, 0)
  assert.equal(f.messages.length, 0)
  const second = await reviewFile(read, 'Agent Mode', validate)
  assert.notEqual(first.hash, second.hash)
  assert.equal((await submit(second.hash, true)).status, 202)
  assert.equal((await submit(second.hash, true)).status, 202)
  assert.equal(f.messages.length, 1)
  await f.deliver()
  assert.equal(f.status(), 'ready')
  const row = f.sql.prepare('SELECT report_json FROM report_submissions WHERE task_id=?').get(f.id)
  assert.deepEqual(JSON.parse(String(row!.report_json)), independent)
})
