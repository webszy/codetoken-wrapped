import assert from 'node:assert/strict'
import { test } from 'node:test'
import { symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { dispatch } from './dispatch.ts'
import { ClaudeAdapter } from './claude.ts'
import { detail, fixture, meta } from './testing.ts'

test('select before discovery, including the two distinct Antigravity targets', async (t) => {
  const { options } = await fixture(t)
  const detect = t.mock.method(ClaudeAdapter.prototype, 'detect', () => { throw new Error('not selected') })
  const one = await dispatch('codex', options)
  assert.deepEqual(one.selectedAgentIds, ['codex'])
  assert.equal(one.batches[0]!.coverage().status, 'not_detected')
  const two = await dispatch('antigravity', options)
  assert.deepEqual(two.selectedAgentIds, ['antigravity-cli', 'antigravity-ide'])
  assert.equal(detect.mock.callCount(), 0)
  await assert.rejects(dispatch('cursor' as 'codex', options))
})

test('each selection isolates adapter failure and rejects mixed collection', async (t) => {
  const { options, home, file } = await fixture(t)
  await symlink(home, join(home, '.claude'))
  await file('.codex/sessions/rollout-x.jsonl', [meta('one'), detail('x')])
  await assert.rejects(dispatch('all' as 'codex', options), /INVALID_AGENT/)
  const claude = await dispatch('claude-code', options)
  assert.equal(claude.batches[0]!.coverage().status, 'error')
  const codex = await dispatch('codex', options)
  assert.equal(codex.batches.length, 1)
  assert.equal(codex.batches[0]!.records.length, 1)
})
