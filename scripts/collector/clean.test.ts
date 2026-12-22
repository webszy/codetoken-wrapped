import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clean } from './clean.ts'
import { dispatch } from './dispatch.ts'
import { identity } from './local.ts'
import { at, fixture, secret } from './testing.ts'

test('cleaning rejects invalid numbers, sanitizes aliases and deduplicates only verified IDE copies', async (t) => {
  const { options } = await fixture(t)
  const run = await dispatch('all', options)
  const tokens = { totalTokens: 3, inputTokens: 2, outputTokens: 1, cachedReadTokens: null, cacheCreationTokens: null, reasoningTokens: null }
  const [codex, , , cli, ide] = run.batches
  for (const batch of [cli!, ide!, codex!]) {
    const type = batch === cli ? 'antigravity_cli_sqlite' : batch === ide ? 'antigravity_ide_local' : 'codex_usage_record'
    batch.response(type, identity(batch.agentId, 'test', { responseId: 'r' }), at, secret, tokens)
  }
  codex!.response('codex_usage_record', identity('codex', 'test', { responseId: 's' }), at, secret, { ...tokens, totalTokens: Infinity })
  clean(run)
  assert.equal(cli!.records.length, 0)
  assert.equal(ide!.records.length, 1)
  assert.equal(codex!.records.length, 1)
  assert.equal(codex!.records[0]!.modelId, 'unknown')
  assert.ok(codex!.problems.has('UNVERIFIED_USAGE'))
})
