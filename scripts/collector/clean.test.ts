import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aggregate } from './aggregate.ts'
import { clean } from './clean.ts'
import { dispatch } from './dispatch.ts'
import { identity } from './local.ts'
import { at, fixture, secret } from './testing.ts'

test('cleaning rejects invalid numbers, sanitizes aliases and deduplicates only verified IDE copies', async (t) => {
  const { options } = await fixture(t)
  const run = await dispatch('antigravity', options)
  const single = await dispatch('codex', options)
  const tokens = { totalTokens: 3, inputTokens: 2, outputTokens: 1, cachedReadTokens: null, cacheCreationTokens: null, reasoningTokens: null }
  const [cli, ide] = run.batches
  const [codex] = single.batches
  for (const batch of [cli!, ide!, codex!]) {
    const type = batch === cli ? 'antigravity_cli_sqlite' : batch === ide ? 'antigravity_ide_local' : 'codex_usage_record'
    batch.response(type, identity(batch.agentId, 'test', { responseId: 'r' }), at, secret, tokens)
  }
  codex!.response('codex_usage_record', identity('codex', 'test', { responseId: 's' }), at, secret, { ...tokens, totalTokens: Infinity })
  clean(run)
  clean(single)
  assert.equal(cli!.records.length, 0)
  assert.equal(ide!.records.length, 1)
  assert.equal(codex!.records.length, 1)
  assert.equal(codex!.records[0]!.modelId, 'unknown')
  assert.ok(codex!.problems.has('UNVERIFIED_USAGE'))
})

const baseTokens = { totalTokens: 20, inputTokens: 15, outputTokens: 5, cachedReadTokens: 3, cacheCreationTokens: 2, reasoningTokens: 1 }
const common = { at, model: 'gemini-2.5-pro', session: 'same.db', tokens: baseTokens }

for (const [name, change, result] of [
  ['identical copies', {}, 'known'],
  ['different dates', { at: '2026-01-02T01:00:00.000Z' }, 'excluded'],
  ['different hours', { at: '2026-01-01T02:00:00.000Z' }, 'excluded'],
  ['different instants in one hour', { at: '2026-01-01T01:00:01.000Z' }, 'excluded'],
  ['different models', { model: 'gemini-2.5-flash' }, 'unknown'],
  ['different sessions', { session: 'other.db' }, 'excluded'],
  ['different token details', { tokens: { ...baseTokens, reasoningTokens: 2 } }, 'excluded'],
] as const) {
  test('P5: Antigravity ' + name + ' in either batch order', async (t) => {
    const { options } = await fixture(t)
    const collect = async (reverse: boolean) => {
      const run = await dispatch('antigravity', options)
      for (const batch of run.batches) {
        batch.detected = true
        const cli = batch.agentId === 'antigravity-cli'
        const copy = cli ? { ...common, ...change } : common
        batch.response(cli ? 'antigravity_cli_sqlite' : 'antigravity_ide_local',
          identity(batch.agentId, copy.session, { responseId: 'shared' }), copy.at, copy.model, copy.tokens)
      }
      if (reverse) run.batches.reverse()
      clean(run)
      // Compare reports in the original selection order after swapping the readers.
      if (reverse) run.batches.reverse()
      return aggregate(run)
    }
    const report = await collect(false)
    assert.deepEqual(await collect(true), report)
    if (result === 'excluded') {
      assert.equal(report.summary.tokens.totalTokens, null)
      assert.equal(report.summary.sessions, null)
      assert.equal(report.summary.activityEvents, 0)
      assert.deepEqual(report.daily, [])
      assert.deepEqual(report.hourly, [])
      assert.deepEqual(report.models, [])
      assert.equal(report.coverage.omittedRecords, 2)
      assert.deepEqual(report.warnings, [{ code: 'UNRESOLVED_DUPLICATE', count: 2 }])
      return
    }
    assert.deepEqual(report.selection.includedAgentIds, ['antigravity-ide'])
    assert.equal(report.summary.tokens.totalTokens, 20)
    assert.equal(report.summary.sessions, 1)
    assert.equal(report.summary.modelRequests, 1)
    assert.equal(report.summary.activityEvents, 1)
    assert.equal(report.daily[0]!.tokens.totalTokens, 20)
    assert.equal(report.hourly[0]!.tokens.totalTokens, 20)
    assert.equal(report.coverage.omittedRecords, 0)
    if (result === 'unknown') {
      assert.deepEqual(report.models, [])
      assert.equal(report.unattributed.models[0]!.tokens.totalTokens, 20)
      assert.deepEqual(report.warnings, [{ code: 'UNKNOWN_MODEL', count: 1 }])
    }
    else {
      assert.equal(report.models[0]!.modelId, common.model)
      assert.deepEqual(report.warnings, [])
    }
  })
}
