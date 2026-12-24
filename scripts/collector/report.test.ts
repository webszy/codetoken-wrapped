import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import Ajv from 'ajv'
import { validateReport } from '../../shared/wrapped/consistency.ts'
import { collectReport } from './report.ts'
import { choices } from './dispatch.ts'
import { at, detail, fixture, meta, secret, usage } from './testing.ts'

const validator = new Ajv({ format: 'full', ownProperties: true }).compile(JSON.parse(
  await readFile(new URL('../../shared/wrapped/report-v1.schema.json', import.meta.url), 'utf8'),
))

test('the documented synthetic V1 example is reproducible from two isolated agent histories', async (t) => {
  const { options, file } = await fixture(t)
  const response = detail('r', { model: 'gpt-5' })
  await file('.codex/sessions/rollout-test.jsonl', [meta('a'), response, response])
  await file('.claude/projects/synthetic/a.jsonl', [{
    type: 'assistant', sessionId: 'b', timestamp: at,
    message: { id: 'r', model: 'claude-opus-4-6', stop_reason: 'end_turn',
      usage: { input_tokens: 30, output_tokens: 5, cache_read_input_tokens: 40, cache_creation_input_tokens: 20 } },
  }])
  const codex = await collectReport('codex', options)
  const claude = await collectReport('claude-code', options)
  assert.ok(validator(codex) && validator(claude))
  assert.equal(codex.summary.tokens.totalTokens, 120)
  assert.equal(claude.summary.tokens.totalTokens, 95)
})

test('all choices produce closed V1 JSON with no local identifiers, path, raw model or network', async (t) => {
  const { options, file, home } = await fixture(t)
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('NETWORK') })
  await file('.codex/sessions/rollout-a.jsonl', [meta(secret, { cwd: secret }), detail(secret, { model: secret, prompt: secret })])
  for (const choice of choices) {
    const report = await collectReport(choice, options)
    const json = JSON.stringify(report)
    assert.ok(validator(report))
    assert.ok(validateReport(JSON.parse(json)).ok)
    assert.ok(!json.includes(secret) && !json.includes(home) && !json.includes('responseId'))
    assert.deepEqual(report, await collectReport(choice, options))
  }
  assert.equal(network.mock.callCount(), 0)
})

test('V1 keeps a genuine zero while partial and cross-year sessions remain incomplete', async (t) => {
  const { options, file, threads } = await fixture(t)
  await file('.codex/sessions/rollout-a.jsonl', [meta('a'), detail('r', { usage: usage(0) }), 'invalid'])
  await threads('.codex/state_1.sqlite', ['b', 30, '2025-01-01T00:00:00Z'])
  const report = await collectReport('codex', options)
  assert.equal(report.coverage.status, 'partial')
  assert.equal(report.summary.tokens.totalTokens, 0)
  assert.equal(report.summary.tokens.outputTokens, null)
  assert.equal(report.activity.activeDays, 1)
  assert.ok(report.warnings.some(w => w.code === 'CROSS_YEAR_SESSION'))
})

test('an unmeasured SQLite session never creates activity or complete model request counts', async (t) => {
  const { options, file, threads } = await fixture(t)
  await file('.codex/sessions/rollout-a.jsonl', [meta('a'), detail('r', { model: 'gpt-5' })])
  await threads('.codex/state_1.sqlite', ['unmeasured', null])
  const report = await collectReport('codex', options)
  assert.equal(report.summary.tokens.totalTokens, 120)
  assert.equal(report.summary.sessions, 2)
  assert.equal(report.summary.activityEvents, 1)
  assert.equal(report.summary.modelRequests, null)
  assert.equal(report.models[0]!.modelRequests, null)
  assert.equal(report.coverage.tokenCoverage.totalTokens, 'partial')
  assert.equal(report.unattributed.date, null)
})

test('unsafe local sums cannot suppress the another product report', async (t) => {
  const { options, file, threads } = await fixture(t)
  await threads('.codex/state_1.sqlite', ['one', Number.MAX_SAFE_INTEGER], ['two', 1])
  await file('.claude/projects/fixture/test.jsonl', [{
    type: 'assistant', sessionId: 'c', timestamp: '2026-02-01T00:00:00Z',
    message: { id: 'r', model: 'claude-sonnet-4-6', stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  }])
  const report = await collectReport('claude-code', options)
  assert.equal((await collectReport('codex', options)).coverage.agents[0]!.status, 'error')
  assert.deepEqual(report.selection.includedAgentIds, ['claude-code'])
  assert.equal(report.summary.tokens.totalTokens, 3)
})
