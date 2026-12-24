import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aggregate } from './aggregate.ts'
import { clean } from './clean.ts'
import { dispatch } from './dispatch.ts'
import { at, detail, fixture, meta, turn } from './testing.ts'

test('single-product time, session fallback, models and unknown shares reconcile independently', async (t) => {
  const { options, file, threads } = await fixture(t)
  await file('.codex/sessions/rollout-one.jsonl', [meta('a'), turn('t'), detail('x'),
    detail('y', {}, '2026-01-02T01:00:00Z')])
  await threads('.codex/state_10.sqlite', ['a', 240], ['session-only', 80])
  await file('.claude/projects/test/b.jsonl', [{
    sessionId: 'b', type: 'assistant', timestamp: at,
    message: { id: 'x', model: 'gpt-5', stop_reason: 'end_turn', usage: {
      input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 60, cache_creation_input_tokens: 30,
    } },
  }])
  const r = aggregate(clean(await dispatch('codex', options)))
  assert.equal(r.summary.tokens.totalTokens, 320)
  assert.equal(r.summary.tokens.inputTokens, null)
  assert.equal(r.summary.sessions, 2)
  assert.equal(r.summary.modelCount, 1)
  assert.equal(r.models.length, 1)
  assert.equal(r.activity.activeDays, 2)
  assert.equal(r.activity.longestStreak, 2)
  assert.equal(r.activity.peakDayTokens, 120)
  assert.equal(r.hourly[0]!.activityEvents, 2)
  assert.equal(r.unattributed.models[0]!.tokens.totalTokens, 80)
  assert.equal(r.unattributed.date!.tokens.totalTokens, 80)
  assert.equal(r.unattributed.hour!.tokens.totalTokens, 80)
})

test('multi-model turn is counted once while both model partitions remain attributable', async (t) => {
  const { options, file } = await fixture(t)
  const part = { inputTokens: 10, outputTokens: 5, totalTokens: 15, modelCalls: 1 }
  await file('.grok/sessions/test/g/updates.jsonl', [{
    timestamp: at, params: { sessionId: 'g', update: { sessionUpdate: 'turn_completed', prompt_id: 'q', usage: {
      inputTokens: 20, outputTokens: 10, totalTokens: 30, modelCalls: 2, modelUsage: { 'grok-4': part, 'grok-code-fast-1': part },
    } } },
  }])
  const r = aggregate(clean(await dispatch('grok-cli', options)))
  assert.equal(r.summary.tokens.totalTokens, 30)
  assert.equal(r.summary.modelRequests, 2)
  assert.equal(r.summary.activityEvents, 1)
  assert.equal(r.models.length, 2)
  assert.equal(r.unattributed.models.length, 0)
  assert.ok(!r.warnings.some(w => w.code === 'UNKNOWN_MODEL'))
})
