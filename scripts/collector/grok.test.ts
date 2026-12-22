import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GrokAdapter } from './grok.ts'
import { modelParts } from './local.ts'
import { at, fixture } from './testing.ts'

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
