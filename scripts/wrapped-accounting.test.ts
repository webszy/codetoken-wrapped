// Synthetic accounting examples only. No log formats, files or installed agents are probed.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aggregateTokens, deriveActivity, normalizeTokenMetrics, sumCounts, validTokenMetrics } from '../shared/wrapped/accounting.ts'
import type { TokenParts, TokenSemantics } from '../shared/wrapped/accounting.ts'
import { assertUniqueLocalUsage } from '../shared/wrapped/local.ts'
import type { NormalizedUsageRecord } from '../shared/wrapped/local.ts'
import { attributeTime, reportWindow } from '../shared/wrapped/time.ts'
import { publicModelId, validateReportSchema } from '../shared/wrapped/schema.ts'

const inclusive: TokenSemantics = { cachedRead: 'included', cacheCreation: 'included', reasoning: 'included' }
const separateInput: TokenSemantics = { cachedRead: 'separate', cacheCreation: 'separate', reasoning: 'included' }
const base: TokenParts = {
  reportedInput: 100, reportedOutput: 20, reportedTotal: 120,
  cachedRead: 60, cacheCreation: 30, reasoning: 5,
}
const canonical = {
  totalTokens: 120, inputTokens: 100, outputTokens: 20, cachedReadTokens: 60, cacheCreationTokens: 30, reasoningTokens: 5,
}

test('Codex input already contains cache and output contains reasoning', () => {
  assert.deepEqual(normalizeTokenMetrics(base, inclusive), canonical)
  assert.deepEqual(normalizeTokenMetrics({ ...base, cacheCreation: null }, inclusive),
    { ...canonical, cacheCreationTokens: null })
  assert.throws(() => normalizeTokenMetrics({ ...base, reportedTotal: 215 }, inclusive), /UNVERIFIED_USAGE/)
})

test('Claude adds uncached, cache-read and cache-creation input exactly once', () => {
  const parts = { ...base, reportedInput: 10, reportedTotal: null }
  assert.deepEqual(normalizeTokenMetrics(parts, separateInput), canonical)
  const missing = normalizeTokenMetrics({ ...parts, cacheCreation: null }, separateInput)
  assert.equal(missing.inputTokens, null)
  assert.equal(missing.totalTokens, null)
  assert.equal(missing.cachedReadTokens, 60)
})

test('Grok ACP and a headless profile with separate cache counters need different semantics', () => {
  const headless = { ...base, reportedInput: 10 }
  assert.deepEqual(normalizeTokenMetrics(base, inclusive), normalizeTokenMetrics(headless, separateInput))
  assert.throws(() => normalizeTokenMetrics(headless, inclusive), /UNVERIFIED_USAGE/)
  assert.throws(() => normalizeTokenMetrics(base, separateInput), /UNVERIFIED_USAGE/)
})

test('Antigravity unknown inclusion keeps a verified total without inventing the splits', () => {
  const unknown: TokenSemantics = { cachedRead: 'unknown', cacheCreation: 'unknown', reasoning: 'unknown' }
  assert.deepEqual(normalizeTokenMetrics({ ...base, cacheCreation: null }, unknown),
    { ...canonical, inputTokens: null, outputTokens: null, cacheCreationTokens: null })
  assert.equal(normalizeTokenMetrics({ ...base, reportedTotal: null }, unknown).totalTokens, null)
  assert.deepEqual(normalizeTokenMetrics({ ...base, reportedInput: 10, reportedOutput: 15 },
    { ...separateInput, reasoning: 'separate' }), canonical)
})

test('unknown subcounts propagate, while verified totals and observed zeros survive aggregation', () => {
  const missing = aggregateTokens([])
  assert.ok(Object.values(missing).every(value => value === null))
  assert.deepEqual(aggregateTokens([canonical, { ...missing, totalTokens: 80 }]), { ...missing, totalTokens: 200 })
  assert.deepEqual(aggregateTokens([canonical, missing]), { ...missing, totalTokens: 120 })
  assert.deepEqual(aggregateTokens([canonical, { ...missing, outputTokens: 50 }]), { ...missing, totalTokens: 120 })
  assert.equal(sumCounts([null, 0]), null)
  assert.equal(sumCounts([null, 0], true), 0)
  assert.equal(sumCounts([0, 0]), 0)
  assert.equal(sumCounts([]), null)
})

test('inconsistent totals, invalid raw values and overflowing partitions fail closed', () => {
  for (const value of [-1, 0.25, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => normalizeTokenMetrics({ ...base, cachedRead: value }, inclusive), /INVALID_COUNT/)
  }
  assert.throws(() => sumCounts([Number.MAX_SAFE_INTEGER, null, 1]), /INVALID_COUNT/)
  for (const patch of [
    { totalTokens: 121 }, { cachedReadTokens: 71 }, { cacheCreationTokens: 41 }, { reasoningTokens: 21 },
    { inputTokens: null, totalTokens: 109 }, { outputTokens: null, totalTokens: 104 },
    { inputTokens: null, outputTokens: null, totalTokens: 94 },
  ]) assert.equal(validTokenMetrics({ ...canonical, ...patch }), false)
})

test('only allowlisted model IDs can leave the adapter', () => {
  assert.equal(publicModelId('gpt-5'), 'gpt-5')
  for (const value of ['gpt-5-private-alias', 'user/repo', 'unknown', null, 0, {}]) {
    assert.equal(publicModelId(value), 'unknown')
  }
})

const response: NormalizedUsageRecord = {
  agentId: 'codex', source: 'codex_usage_record', adapterVersion: '0.0.1',
  kind: 'response', modelId: 'gpt-5', tokens: canonical, modelRequests: 1,
  time: { precision: 'event', at: '2026-03-01T00:00:00.000Z' },
  identity: { originAgentId: 'codex', sessionId: 's', requestId: 'req', responseId: 'res', eventId: 'evt' },
}
const fallback: NormalizedUsageRecord = {
  ...response, source: 'codex_threads', kind: 'session_total', modelRequests: null,
  tokens: { ...aggregateTokens([]), totalTokens: 120 }, modelId: 'unknown',
  identity: { ...response.identity, requestId: null, responseId: null, eventId: null },
  time: { precision: 'session', startedAt: '2026-01-01T00:00:00.000Z', endedAt: '2026-02-01T00:00:00.000Z' },
}

test('stable identities detect archived, streaming, fork and mixed-format duplicates', () => {
  for (const key of ['requestId', 'responseId', 'eventId'] as const) {
    const identity = { ...fallback.identity, sessionId: 'fork', [key]: response.identity[key] }
    const copy = { ...response, source: 'codex_token_count' as const, identity }
    assert.throws(() => assertUniqueLocalUsage([response, copy]), /DUPLICATE_USAGE/)
  }
  const final = { ...response, tokens: { ...canonical, totalTokens: 130, outputTokens: 30 } }
  assert.throws(() => assertUniqueLocalUsage([response, final]), /DUPLICATE_USAGE/)
  assert.throws(() => assertUniqueLocalUsage([{ ...response, identity: fallback.identity }]), /UNRESOLVED_DUPLICATE/)
  assert.equal(validateReportSchema(response).ok, false)
})

test('SQLite fallback and detail are mutually exclusive for the same session in either order', () => {
  assert.throws(() => assertUniqueLocalUsage([response, fallback]), /OVERLAPPING_SESSION/)
  assert.throws(() => assertUniqueLocalUsage([fallback, response]), /OVERLAPPING_SESSION/)
  assert.throws(() => assertUniqueLocalUsage([fallback, fallback]), /OVERLAPPING_SESSION/)
  assert.doesNotThrow(() => assertUniqueLocalUsage([
    response, { ...fallback, identity: { ...fallback.identity, sessionId: 'other' } },
  ]))
  const untraceable = { ...response, identity: { ...response.identity, sessionId: null } }
  assert.throws(() => assertUniqueLocalUsage([untraceable, fallback]), /UNRESOLVED_DUPLICATE/)
  assert.throws(() => assertUniqueLocalUsage([fallback, untraceable]), /UNRESOLVED_DUPLICATE/)
})

test('cloned IDE to CLI history uses original identity, independent agents can reuse an ID', () => {
  const ide = {
    ...response, agentId: 'antigravity-ide' as const, source: 'antigravity_ide_local' as const,
    identity: { ...response.identity, originAgentId: 'antigravity-ide' as const },
  }
  const imported = { ...ide, agentId: 'antigravity-cli' as const, source: 'antigravity_cli_sqlite' as const }
  assert.throws(() => assertUniqueLocalUsage([ide, imported]), /DUPLICATE_USAGE/)
  assert.doesNotThrow(() => assertUniqueLocalUsage([response, ide]))
})

const year = 2026
const collectedAt = '2027-02-01T00:00:00.000Z'
const shanghai = reportWindow({ year, timeZone: 'Asia/Shanghai', collectedAt })
const event = (at: string) => ({ precision: 'event', at } as const)

test('local calendar year is half-open and truncated at collection time', () => {
  assert.equal(shanghai.startAt, '2025-12-31T16:00:00.000Z')
  assert.equal(shanghai.endAt, '2026-12-31T16:00:00.000Z')
  assert.deepEqual(attributeTime(event(shanghai.startAt), shanghai), { included: true, date: '2026-01-01', hour: 0 })
  assert.equal(attributeTime(event(shanghai.endAt), shanghai).included, false)
  const cutoff = '2026-03-01T09:30:00.000Z'
  const limited = reportWindow({ year, timeZone: 'Asia/Kathmandu', collectedAt: cutoff })
  assert.equal(limited.startAt, '2025-12-31T18:15:00.000Z')
  assert.equal(limited.endAt, cutoff)
  assert.equal(attributeTime(event(cutoff), limited).included, false)
  assert.throws(() => reportWindow({ year, timeZone: 'UTC', collectedAt: '2025-01-01T00:00:00.000Z' }))
})

test('same event can be in a different year, month, day and hour by zone', () => {
  const la = reportWindow({ year, timeZone: 'America/Los_Angeles', collectedAt })
  assert.equal(attributeTime(event(shanghai.startAt), la).included, false)
  const point = event('2026-02-01T02:00:00.000Z')
  assert.deepEqual(attributeTime(point, la), { included: true, date: '2026-01-31', hour: 18 })
  assert.deepEqual(attributeTime(point, shanghai), { included: true, date: '2026-02-01', hour: 10 })
  for (const at of ['2026-02-31T02:00:00.000Z', '2026-01-01T25:00:00.000Z', '2026-02-01']) {
    assert.throws(() => attributeTime(event(at), la))
  }
})

test('session-only totals never create artificial daily or hourly activity', () => {
  const interval = { precision: 'session', startedAt: shanghai.startAt, endedAt: '2026-11-01T00:00:00.000Z' } as const
  assert.deepEqual(attributeTime(interval, shanghai), { included: true, date: null, hour: null })
  assert.deepEqual(attributeTime({ ...interval, endedAt: shanghai.endAt }, shanghai),
    { included: false, warning: 'CROSS_YEAR_SESSION' })
  assert.deepEqual(attributeTime({ ...interval, startedAt: '2025-12-31T15:59:59.999Z' }, shanghai),
    { included: false, warning: 'CROSS_YEAR_SESSION' })
  assert.deepEqual(attributeTime({ ...interval, endedAt: null }, shanghai),
    { included: false, warning: 'INCOMPLETE_SESSION' })
  assert.deepEqual(attributeTime({ precision: 'unknown' }, shanghai), { included: false, warning: 'MISSING_TIMESTAMP' })
  assert.deepEqual(attributeTime({ precision: 'day', date: '2026-04-03' }, shanghai),
    { included: true, date: '2026-04-03', hour: null })
})

test('streaks use calendar labels across DST, ties choose the earliest date and hour', () => {
  const ny = reportWindow({ year, timeZone: 'America/New_York', collectedAt })
  assert.deepEqual(attributeTime(event('2026-11-01T05:30:00.000Z'), ny), attributeTime(event('2026-11-01T06:30:00.000Z'), ny))
  const rows = ['2026-03-09', '2026-03-07', '2026-03-08', '2026-03-11']
    .map(date => ({ date, activityEvents: 1, tokens: canonical }))
  const hours = [23, 8].map(hour => ({ hour, activityEvents: 2, tokens: canonical }))
  assert.deepEqual(deriveActivity(rows, hours),
    { activeDays: 4, longestStreak: 3, peakDayTokens: 120, peakDate: '2026-03-07', mostActiveHour: 8 })
})
