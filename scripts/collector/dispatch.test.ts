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

test('all isolates a failed source and continues scanning other registered adapters', async (t) => {
  const { options, home, file } = await fixture(t)
  await symlink(home, join(home, '.claude'))
  await file('.codex/sessions/rollout-x.jsonl', [meta('one'), detail('x')])
  const run = await dispatch('all', options)
  assert.deepEqual(run.selectedAgentIds, [])
  assert.equal(run.batches.length, 5)
  assert.equal(run.batches.find(b => b.agentId === 'claude-code')!.coverage().status, 'error')
  assert.equal(run.batches.find(b => b.agentId === 'codex')!.records.length, 1)
  assert.equal(run.batches.find(b => b.agentId === 'grok-cli')!.coverage().status, 'not_detected')
})
