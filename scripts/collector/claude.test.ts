import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ClaudeAdapter } from './claude.ts'
import { at, fixture, secret } from './testing.ts'

const message = (id: string, output = 20, end = true) => ({
  type: 'assistant', sessionId: 's', requestId: 'q' + id, timestamp: at,
  message: { id, model: 'claude-sonnet-4-6', stop_reason: end ? 'end_turn' : null, content: secret,
    usage: { input_tokens: 10, cache_read_input_tokens: 60, cache_creation_input_tokens: 30, output_tokens: output } },
})
const root = '.claude/projects/synthetic/'
test('Claude folds final usage across streams, shared parent/subagent and ignores stats-cache', async (t) => {
  const { options, file } = await fixture(t)
  await file(root + 's.jsonl', [message('first', 40, false), message('first'), message('first', 1, false)])
  await file(root + 's/subagents/agent-test.jsonl', [message('first'), message('second')])
  await file('.claude/stats-cache.json', [message('ignore')])
  const batch = await new ClaudeAdapter(options).collect()
  assert.equal(batch.records.length, 2)
  assert.equal(batch.duplicates, 3)
  assert.deepEqual(batch.records[0]!.tokens, {
    inputTokens: 100, outputTokens: 20, totalTokens: 120, cachedReadTokens: 60, cacheCreationTokens: 30, reasoningTokens: null,
  })
  assert.ok(!JSON.stringify(batch.records).includes(secret))
})
test('Claude incomplete stream, contradictory finals and unknown cache counters fail closed', async (t) => {
  const { options, file } = await fixture(t)
  const partial = message('missing')
  Reflect.deleteProperty(partial.message.usage, 'cache_creation_input_tokens')
  await file(root + 's.jsonl', [message('a'), message('a', 21), message('unfinished', 3, false), partial])
  const batch = await new ClaudeAdapter(options).collect()
  assert.equal(batch.records.length, 1)
  assert.equal(batch.records[0]!.tokens.inputTokens, null)
  assert.equal(batch.records[0]!.tokens.totalTokens, null)
  assert.ok(batch.problems.has('INCOMPLETE_SESSION'))
  assert.ok(batch.problems.has('UNRESOLVED_DUPLICATE'))
})
