import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { validateReport } from '../../shared/wrapped/consistency.ts'
import { detail, fixture, meta, secret } from './testing.ts'

test('published collector, embedded Skill and prompt digest match current sources', () => {
  const result = spawnSync(process.execPath, ['scripts/build-collector.mjs', '--check'], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
})

test('standalone collector runs in isolation without dependencies, rejects unsafe arguments', async (t) => {
  const { home, file } = await fixture(t)
  await file('.codex/sessions/rollout-synthetic.jsonl.zst', [meta(secret), detail(secret, {}, '2025-01-01T01:00:00Z')])
  await copyFile('public/collector/wrapped.mjs', join(home, 'wrapped.mjs'))
  const invoke = (...args: string[]) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--permission',
    '--allow-fs-read=' + home, 'wrapped.mjs', '--home', home, ...args], { cwd: home, env: {}, encoding: 'utf8' })
  const p = invoke('--agent', 'codex', '--year', '2025', '--timezone', 'UTC')
  assert.equal(p.status, 0, p.stderr.slice(-200))
  assert.ok(!p.stdout.includes(secret))
  const report = JSON.parse(p.stdout)
  assert.ok(validateReport(report).ok)
  assert.equal(report.summary.tokens.totalTokens, 120)
  for (const args of [[], ['--agent', 'invalid'], ['--agent', 'all'], ['--agent', 'antigravity-ide'], ['--agent', 'codex', '--timezone', 'Private/Invalid'],
    ['--agent', 'codex', '--upload'], ['--agent', 'codex', '--agent=all']]) {
    const failure = invoke(...args)
    assert.equal(failure.status, 1)
    assert.equal(failure.stdout, '')
    assert.equal(failure.stderr.trim(), 'INVALID_OPTIONS_OR_TIME')
  }
})
