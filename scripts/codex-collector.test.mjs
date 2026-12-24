import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile, symlink, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { zstdCompressSync } from 'node:zlib'
import { collect } from '../public/collector/codex.mjs'
import { createWrappedPrompt, promptLabel, reportYear } from '../app/constants/prompt.ts'

const schema = JSON.parse(await readFile(new URL('../public/collector/schema.json', import.meta.url)))
const privateMarker = 'NEVER-EXPORT-12345'
const session = { type: 'session_meta', payload: { id: privateMarker, cwd: privateMarker } }
const turn = name => ({ type: 'turn_context', payload: { model: name, instructions: privateMarker } })
const usage = (input, output, cached) => ({
  input_tokens: input, output_tokens: output, cached_input_tokens: cached, total_tokens: input + output,
})
function event(timestamp, total, last) {
  return { timestamp, type: 'event_msg', payload: { type: 'token_count', info: {
    total_token_usage: total, last_token_usage: last,
  } } }
}

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'wrapped-test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  async function add(name, rows, archived = false) {
    const dir = archived ? join(home, 'archived_sessions') : join(home, 'sessions', '2026', '01', '01')
    await mkdir(dir, { recursive: true })
    const path = join(dir, 'rollout-' + name + '.jsonl' + (archived ? '.zst' : ''))
    const lines = rows.map(row => JSON.stringify(row)).join('\n')
    await writeFile(path, archived ? zstdCompressSync(lines) : lines)
    return path
  }
  return { home, add }
}

test('counts new usage only, across resumed sessions, snapshots and compressed duplicates', async (t) => {
  const { home, add } = await fixture(t)
  const first = event('2026-01-01T00:00:00Z', usage(105, 7, 52), usage(5, 2, 2))
  await add('a', [session, turn('provider/gpt-5'), first, first,
    event('2026-01-02T02:00:00Z', usage(115, 8, 54), usage(10, 1, 2))])
  await add('backup', [session, turn('gpt-5'), first], true)
  await add('resume', [{ type: 'session_meta', payload: { id: 'child', session_id: privateMarker } },
    turn('gpt-5.4'), event('2026-01-04T02:00:00Z', usage(119, 9, 57), usage(4, 1, 3))], true)
  const result = await collect(home)
  assert.deepEqual(result, await collect(home))
  assert.equal(result.status, 'ok')
  assert.equal(result.sessions, 1)
  assert.equal(result.activeDays, 3)
  assert.equal(result.longestStreak, 2)
  assert.deepEqual(result.tokens, { input: 19, output: 4, total: 23, cachedInput: 7 })
  assert.deepEqual(result.dailyTokens, { '2026-01-01': 7, '2026-01-02': 11, '2026-01-04': 5 })
  assert.deepEqual(result.modelTokens, { 'gpt-5': 18, 'gpt-5.4': 5 })
  assert.deepEqual(result.hourlyActivity, { '00': 1, '02': 2 })
  assert.equal(result.diagnostics.duplicates, 2)
})

test('uses UTC year boundaries and differences for cumulative-only snapshots', async (t) => {
  const { home, add } = await fixture(t)
  await add('boundary', [session,
    event('2026-01-01T00:00:00+08:00', usage(20, 4, 8)),
    event('2026-01-01T08:00:00+08:00', usage(27, 8, 11)),
    event('2027-01-01T07:59:59+08:00', usage(31, 10, 12)),
    event('2027-01-01T00:00:00Z', usage(60, 20, 21))])
  const result = await collect(home)
  assert.deepEqual(result.coverage, { from: '2026-01-01T00:00:00.000Z', to: '2026-12-31T23:59:59.000Z' })
  assert.deepEqual(result.tokens, { total: 17, input: 11, output: 6, cachedInput: 4 })
  assert.equal(result.longestStreak, 1)
})

test('last-only measurements, missing cached data and untrusted strings stay within the whitelist', async (t) => {
  const { home, add } = await fixture(t)
  const call = event('2026-01-31T23:59:59Z', null, usage(9, 2))
  await add('private', [session, turn(privateMarker),
    { type: 'response_item', payload: { content: privateMarker, source: privateMarker } },
    { type: 'event_msg', payload: { type: 'user_message', message: privateMarker } },
    call, call, event('2026-02-01T00:00:00Z', null, usage(9, 2))])
  const result = await collect(home)
  assert.equal(result.status, 'partial')
  assert.equal(result.tokens.cachedInput, null)
  assert.equal(result.longestStreak, 2)
  assert.deepEqual(result.modelTokens, { unknown: 22 })
  assert(!JSON.stringify(result).includes(privateMarker))
  assert.deepEqual(Object.keys(result).sort(), [...schema.required].sort())
  assert.deepEqual(Object.keys(result.tokens).sort(), [...schema.properties.tokens.required].sort())
})

test('invalid dates, bad counts and unreadable archives are not fabricated or exposed', async (t) => {
  const { home, add } = await fixture(t)
  await add('bad', [session, event('2026-02-30T00:00:00Z', usage(1, 1, 0)),
    event('2026-02-01T00:00:00Z', usage(3, 2, 9))])
  const bad = await add('broken', [], true)
  await writeFile(bad, 'invalid archive')
  const result = await collect(home)
  assert.equal(result.status, 'error')
  assert.equal(result.tokens.total, 0)
  assert.equal(result.diagnostics.skippedRecords, 2)
  assert.equal(result.diagnostics.readErrors, 1)
  assert(!JSON.stringify(result).includes(home))
})

test('empty CLI returns one JSON object and ignores unrelated files and symlinks', async (t) => {
  const { home } = await fixture(t)
  const folder = join(home, 'sessions')
  await mkdir(folder)
  const other = join(folder, 'unrelated.jsonl')
  await writeFile(other, JSON.stringify(event('2026-01-01T00:00:00Z', usage(3, 2, 1))))
  await symlink(other, join(folder, 'rollout-ignore.jsonl'))
  const result = spawnSync(process.execPath, ['public/collector/codex.mjs'], {
    env: { ...process.env, CODEX_HOME: home }, encoding: 'utf8',
  })
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  const report = JSON.parse(result.stdout)
  assert.equal(report.status, 'no_data')
  assert.equal(report.sessions, 0)
  assert.equal(report.coverage, null)
  assert.deepEqual(report.dailyTokens, {})
})

test('the homepage prompt uses the selected agent and current origin, separate from its label', () => {
  assert.equal(reportYear, schema.properties.year.const)
  assert.throws(() => createWrappedPrompt('https://wrapped.codetoken.cloud', 'all'), /INVALID_AGENT/)
  assert.equal(promptLabel('codex'), 'Generate my 2026 Codex Wrapped.')
  for (const origin of ['http://localhost:3000', 'https://preview.example', 'https://wrapped.codetoken.cloud']) {
    for (const [agent, name] of Object.entries({
      codex: 'codex', claude: 'claude-code', antigravity: 'antigravity', grok: 'grok-cli',
    })) {
      const prompt = createWrappedPrompt(origin, agent)
      assert.ok(prompt.includes(origin + '/skill.md'))
      assert.ok(prompt.includes('--agent ' + name + ' --year 2026 '))
      assert.equal(prompt.match(/--agent /g).length, 1)
      assert.match(prompt, /SHA-256 against [a-f0-9]{64}/)
      assert.ok(prompt.includes('Do not upload'))
      assert.ok(!promptLabel(agent).includes('http'))
      assert.equal(prompt.includes('Discover all supported'), agent === 'all')
    }
  }
})
