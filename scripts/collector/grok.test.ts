import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GrokAdapter } from './grok.ts'
import { modelParts } from './local.ts'
import { collectReport } from './report.ts'
import { at, detail, fixture, meta } from './testing.ts'

const root = '.grok/sessions/project/'
const part = { inputTokens: 50, outputTokens: 10, totalTokens: 60, cachedReadTokens: 30, cacheCreationTokens: 15, reasoningTokens: 2, modelCalls: 1 }
const usage = { inputTokens: 100, outputTokens: 20, totalTokens: 120, cachedReadTokens: 60,
  cacheCreationTokens: 30, reasoningTokens: 4, modelCalls: 2, modelUsage: { 'grok-4': part, 'grok-code-fast-1': part } }
const acp = (prompt_id: string, fields = {}) => ({
  timestamp: Date.parse(at) / 1000,
  params: { sessionId: 's', update: { sessionUpdate: 'turn_completed', prompt_id, usage, ...fields } },
})

test('Grok ACP turns keep verified model split, fork copies and children do not add spend', async (t) => {
  const { file, options } = await fixture(t)
  await file(root + 'a/updates.jsonl', [acp('1'), acp('2')])
  await file(root + 'b/updates.jsonl', [acp('1')])
  await file(root + 'c/summary.json', [{ session_kind: 'subagent', parent_session_id: 's' }])
  await file(root + 'c/updates.jsonl', [acp('child')])
  const batch = await new GrokAdapter(options).collect()
  assert.equal(batch.records.length, 2)
  assert.equal(batch.records[0]!.tokens.inputTokens, 100)
  assert.equal(batch.records[0]!.modelRequests, 2)
  assert.equal(modelParts.get(batch.records[0]!)!.length, 2)
  assert.equal(batch.duplicates, 1)
})
test('Grok terminal headless input excludes caches, stream and context updates are excluded', async (t) => {
  const { file, options } = await fixture(t)
  await file(root + 'a/headless.jsonl', [{ type: 'usage', usage }, {
    type: 'end', timestamp: at, sessionId: 'h', requestId: 'q', num_turns: 2,
    usage: { input_tokens: 10, cache_read_input_tokens: 60, cache_creation_input_tokens: 30, output_tokens: 20, total_tokens: 120 },
  }])
  await file(root + 'b/updates.jsonl', [acp('no', { usage: undefined, _meta: { totalTokens: 900 } }),
    acp('broken', { usage: { ...usage, totalTokens: 50 } })])
  const batch = await new GrokAdapter(options).collect()
  assert.equal(batch.records.length, 1)
  assert.equal(batch.records[0]!.tokens.totalTokens, 120)
  assert.equal(batch.records[0]!.tokens.inputTokens, 100)
  assert.equal(batch.records[0]!.modelRequests, null)
  assert.equal(batch.coverage().status, 'partial')
})

test('Grok accepts completed metadata usage and isolates a saved result copied before its ACP source', async (t) => {
  const { file, options } = await fixture(t)
  const terminal = { timestamp: at, sessionId: 's', requestId: 'other', usage: {
    input_tokens: 10, cache_read_input_tokens: 60, cache_creation_input_tokens: 30, output_tokens: 20, total_tokens: 120,
  } }
  await file(root + 'a/headless.json', [terminal])
  await file(root + 'b/updates.jsonl', [acp('q', { usage: undefined, _meta: { usage } })])
  await file(root + 'c/headless.json', [{ ...terminal, requestId: 'standalone', sessionId: 't', usage_is_incomplete: true }])
  const batch = await new GrokAdapter(options).collect()
  assert.equal(batch.records.length, 2)
  assert.ok(batch.problems.has('UNRESOLVED_DUPLICATE'))
  assert.ok(batch.problems.has('INCOMPLETE_SESSION'))
  assert.equal(batch.coverage().status, 'partial')
})

const split = (left: object, right: object) => ({
  'grok-4': { totalTokens: 10, ...left },
  'grok-code-fast-1': { totalTokens: 10, ...right },
})
for (const [name, fields, expected] of [
  ['complete split with mixed spellings', { modelCalls: 3, modelUsage: split({ model_calls: 2 }, { modelCalls: 1 }) }, [2, 1]],
  ['complete sum below parent', { modelCalls: 3, modelUsage: split({ modelCalls: 1 }, { modelCalls: 1 }) }, null],
  ['complete sum above parent', { modelCalls: 3, modelUsage: split({ modelCalls: 3 }, { modelCalls: 1 }) }, null],
  ['partial split within parent', { model_calls: 3, modelUsage: split({ model_calls: 2 }, {}) }, [2, null]],
  ['partial split at parent', { modelCalls: 3, modelUsage: split({ modelCalls: 3 }, { modelCalls: null }) }, [3, null]],
  ['partial split above parent', { modelCalls: 3, modelUsage: split({ modelCalls: 4 }, {}) }, null],
  ['conflicting aliases', { modelCalls: 3, modelUsage: split({ modelCalls: 2, model_calls: 3 }, { modelCalls: 1 }) }, null],
  ['multi-call turn without split', { model_calls: 3 }, null],
  ['invalid split type', { modelCalls: 3, modelUsage: [] }, null],
  ['partial child token detail absent from parent', { modelCalls: 3, modelUsage: split({ cachedReadTokens: 2 }, {}) }, null],
] as const) {
  test('P6: Grok ' + name, async (t) => {
    const { file, options } = await fixture(t)
    await file(root + 'a/updates.jsonl', [acp('turn', { model: 'grok-4', usage: { totalTokens: 20, ...fields } })])
    const report = await collectReport('grok-cli', options)
    assert.equal(report.summary.tokens.totalTokens, 20)
    assert.equal(report.summary.modelRequests, 3)
    assert.equal(report.summary.activityEvents, 1)
    assert.equal(report.coverage.status, 'success')
    assert.equal(report.coverage.tokenCoverage.totalTokens, 'complete')
    assert.equal(report.coverage.omittedRecords, 0)
    if (expected) {
      assert.deepEqual(report.models.map(m => m.modelRequests), expected)
      assert.deepEqual(report.models.map(m => m.tokens.totalTokens), [10, 10])
      assert.deepEqual(report.unattributed.models, [])
      assert.deepEqual(report.warnings, [])
    }
    else {
      assert.deepEqual(report.models, [])
      assert.deepEqual(report.unattributed.models, [{
        agentId: 'grok-cli', modelId: 'unknown', tokens: report.summary.tokens, modelRequests: 3,
      }])
      assert.deepEqual(report.warnings, [{ code: 'UNKNOWN_MODEL', count: 1 }])
    }
  })
}

test('P6: unknown parent and partial counts stay unknown, even for one missing part', async (t) => {
  const { file, options } = await fixture(t)
  const path = root + 'a/updates.jsonl'
  await file(path, [acp('turn', { usage: { totalTokens: 20, modelUsage: split({ modelCalls: 1 }, {}) } })])
  const partial = await collectReport('grok-cli', options)
  assert.equal(partial.summary.modelRequests, null)
  assert.deepEqual(partial.models.map(m => m.modelRequests), [1, null])
  await file(path, [acp('single', { usage: { totalTokens: 20, modelCalls: 2, modelUsage: { 'grok-4': { totalTokens: 20 } } } })])
  const single = await collectReport('grok-cli', options)
  assert.equal(single.summary.modelRequests, 2)
  assert.equal(single.models[0]!.modelRequests, null)
})

test('P6: All retains Codex and the verified Grok turn when its known model calls exceed the parent', async (t) => {
  const { file, options } = await fixture(t)
  await file('.codex/sessions/rollout-test.jsonl', [meta('codex'), detail('c', { model: 'gpt-5' })])
  await file(root + 'a/updates.jsonl', [acp('turn', {
    model: 'grok-4', usage: { totalTokens: 20, modelCalls: 1, modelUsage: split({ modelCalls: 2 }, { modelCalls: null }) },
  })])
  const report = await collectReport('all', options)
  assert.deepEqual(report.agents.map(a => [a.agentId, a.tokens.totalTokens, a.modelRequests, a.status]),
    [['codex', 120, 1, 'success'], ['grok-cli', 20, 1, 'success']])
  assert.equal(report.summary.tokens.totalTokens, 140)
  assert.equal(report.summary.modelRequests, 2)
  assert.equal(report.summary.activityEvents, 2)
  assert.equal(report.coverage.status, 'success')
  assert.equal(report.coverage.tokenCoverage.totalTokens, 'complete')
  assert.deepEqual(report.models.map(m => m.modelId), ['gpt-5'])
  assert.equal(report.unattributed.models[0]!.tokens.totalTokens, 20)
  assert.equal(report.unattributed.models[0]!.modelRequests, 1)
  assert.ok(report.warnings.some(w => w.code === 'UNKNOWN_MODEL'))
})

test('P6: headless snake case split supplies exact calls only when complete', async (t) => {
  const { file, options } = await fixture(t)
  await file(root + 'a/headless.json', [{
    type: 'result', timestamp: at, session_id: 's', request_id: 'q',
    usage: { total_tokens: 20, model_usage: split({ model_calls: 0 }, { model_calls: 2 }) },
  }])
  const report = await collectReport('grok-cli', options)
  assert.equal(report.summary.modelRequests, 2)
  assert.deepEqual(report.models.map(m => m.modelRequests), [0, 2])
  assert.equal(report.summary.activityEvents, 1)
})

test('P6: unsafe partial model counts across turns cannot block All or erase parent usage', async (t) => {
  const { file, options } = await fixture(t)
  await file('.codex/sessions/rollout-test.jsonl', [meta('codex'), detail('c', { model: 'gpt-5' })])
  const path = root + 'a/updates.jsonl'
  const rows = [Number.MAX_SAFE_INTEGER, 1].map((modelCalls, i) => acp(String(i), {
    usage: { totalTokens: 20, modelUsage: split({ modelCalls }, {}) },
  }))
  await file(path, rows)
  const report = await collectReport('all', options)
  assert.equal(report.summary.tokens.totalTokens, 160)
  assert.equal(report.summary.modelRequests, null)
  assert.equal(report.summary.activityEvents, 3)
  assert.equal(report.unattributed.models[0]!.tokens.totalTokens, 40)
  assert.equal(report.unattributed.models[0]!.modelRequests, null)
  assert.equal(report.models[0]!.modelRequests, 1)
  await file(path, rows.reverse())
  assert.deepEqual(await collectReport('all', options), report)
})
