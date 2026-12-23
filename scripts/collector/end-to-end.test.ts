import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { createWrappedPrompt } from '../../app/constants/prompt.ts'
import type { RainAgent } from '../../app/constants/rain-content.ts'
import { validateReport } from '../../shared/wrapped/consistency.ts'
import { at, detail, fixture, meta, secret, turn } from './testing.ts'

// Run the exact published payload with the arguments from each homepage prompt.
// Test history is synthetic, outside the repo, with no credentials or npm modules.
test('homepage to embedded collector to private V1 JSON for all five choices', async (t) => {
  const { home, file, threads } = await fixture(t)
  const skill = await readFile('public/skill.md', 'utf8')
  const source = skill.match(/^\x60{3}javascript\n([\s\S]*?\n)\x60{3}$/m)![1]!
  const hash = createHash('sha256').update(source).digest('hex')
  await file('wrapped.mjs', source)
  const timestamp = at
  await file('.codex/sessions/rollout-test.jsonl.zst', [meta(secret), turn('test'), detail('r', {}, timestamp)])
  await threads('.codex/state_1.sqlite', ['other', 8, timestamp, timestamp])
  await file('.claude/projects/test/synthetic.jsonl', [{
    sessionId: secret, timestamp, type: 'assistant',
    message: { id: secret, model: 'claude-sonnet-4-6', stop_reason: 'end_turn', content: secret,
      usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 7, cache_creation_input_tokens: 3 } },
  }])
  await file('.grok/sessions/test/g/updates.jsonl', [{
    timestamp, params: { sessionId: secret, update: { sessionUpdate: 'turn_completed', prompt_id: secret, model: 'grok-4',
      usage: { inputTokens: 7, outputTokens: 3, totalTokens: 10, modelCalls: 1 } } },
  }])
  // gen_metadata containing input 10, cache creation 1, read 5, full output 20,
  // response r, and a real Timestamp in the older time field. IDE duplicates CLI.
  const sec = Date.parse(timestamp) / 1000
  const blob = Buffer.from([10, 26, 34, 15, 16, 10, 24, 20, 32, 1, 40, 5, 72, 5, 80, 15, 90, 1, 114,
    74, 8, 34, 6, 8, ...[0, 7, 14, 21, 28].map((shift, i) => ((sec >>> shift) & 127) | (i === 4 ? 0 : 128))])
  blob[1] = blob.length - 2
  for (const root of ['antigravity', 'antigravity-cli']) {
    const db = new DatabaseSync(await file('.gemini/' + root + '/conversations/fixture.db', ''))
    db.exec('CREATE TABLE gen_metadata(idx INTEGER, data BLOB)')
    db.prepare('INSERT INTO gen_metadata VALUES(?,?)').run(0, blob)
    db.close()
  }
  const original = await readdir(home, { recursive: true })
  const before = await Promise.all(original.filter(path => /\.(zst|jsonl|sqlite|db)$/.test(path)).map(async path =>
    ({ path, contents: await readFile(join(home, path)) })))
  const expected: Record<RainAgent, number> = { codex: 128, claude: 25, grok: 10, antigravity: 36, all: 199 }
  for (const agent of Object.keys(expected) as RainAgent[]) {
    const prompt = createWrappedPrompt('https://wrapped.codetoken.cloud', agent)
    assert.ok(prompt.includes(hash))
    const args = prompt.match(/--agent [a-z-]+ --year \d{4}/)![0].split(' ')
    assert.equal(args[3], timestamp.slice(0, 4))
    const p = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'wrapped.mjs', ...args, '--timezone', 'UTC'],
      { env: { HOME: home, USERPROFILE: home }, cwd: home, encoding: 'utf8', timeout: 5000 })
    assert.equal(p.status, 0, p.stderr)
    assert.ok(!p.stdout.includes(secret) && !p.stdout.includes(home))
    const report = JSON.parse(p.stdout)
    assert.ok(validateReport(report).ok)
    assert.equal(report.summary.tokens.totalTokens, expected[agent], agent)
    assert.equal(report.selection.mode, agent === 'all' ? 'auto' : 'selected')
    assert.equal(report.coverage.agents.length, agent === 'all' ? 5 : agent === 'antigravity' ? 2 : 1)
    assert.equal(report.activity.activeDays, 1)
  }
  assert.deepEqual(await readdir(home, { recursive: true }), original)
  for (const { path, contents } of before) assert.deepEqual(await readFile(join(home, path)), contents)
})

test('a selected source with no usable history never reports invented tokens', async (t) => {
  const { home, file } = await fixture(t)
  const src = await readFile('public/collector/wrapped.mjs', 'utf8')
  await file('wrapped.mjs', src)
  await file('.grok/sessions/s/one/updates.jsonl', [{ timestamp: at, params: { update: { sessionUpdate: 'usage_update', contextTokensUsed: 4000 } } }])
  const p = spawnSync(process.execPath, ['wrapped.mjs', '--agent', 'grok-cli', '--home', home], { cwd: home, encoding: 'utf8' })
  assert.equal(p.status, 0)
  assert.equal(JSON.parse(p.stdout).summary.tokens.totalTokens, null)
})

test('P6: the embedded All collector keeps Codex and downgrades a contradictory Grok split', async (t) => {
  const { home, file } = await fixture(t)
  const skill = await readFile('public/skill.md', 'utf8')
  await file('wrapped.mjs', skill.match(/^\x60{3}javascript\n([\s\S]*?\n)\x60{3}$/m)![1]!)
  await file('.codex/sessions/rollout-a.jsonl', [meta('s'), detail('ok', { model: 'gpt-5' })])
  await file('.grok/sessions/test/g/updates.jsonl', [{
    timestamp: at, params: { sessionId: 'g', update: { sessionUpdate: 'turn_completed', prompt_id: 'q', model: 'grok-4',
      usage: { totalTokens: 20, modelCalls: 1, modelUsage: {
        'grok-4': { totalTokens: 10, modelCalls: 2 }, 'grok-code-fast-1': { totalTokens: 10 },
      } } } },
  }])
  const p = spawnSync(process.execPath, ['wrapped.mjs', '--agent', 'all', '--home', home, '--timezone', 'UTC'],
    { cwd: home, env: {}, encoding: 'utf8', timeout: 5000 })
  assert.equal(p.status, 0, p.stderr)
  const report = JSON.parse(p.stdout)
  assert.ok(validateReport(report).ok)
  assert.equal(report.summary.tokens.totalTokens, 140)
  assert.equal(report.summary.modelRequests, 2)
  assert.equal(report.models[0].tokens.totalTokens, 120)
  assert.equal(report.unattributed.models[0].tokens.totalTokens, 20)
})
