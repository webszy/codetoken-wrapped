import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { resolveAnnualLevel } from '../app/utils/report/annual-level.ts'
import { formatLetterTokens, formatReportNumber, fullReportNumber } from '../app/utils/report/format-number.ts'
import { toLetterData } from '../app/utils/report/letter-data.ts'
import { createLetterFixture } from '../app/utils/report/letter-fixture.ts'
import { observationAt, part } from '../app/utils/report/habits-print.ts'
import { deriveActivity } from '../shared/wrapped/accounting.ts'
import { validateReport } from '../shared/wrapped/consistency.ts'

function example(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/wrapped/synthetic-${name}.json`, import.meta.url), 'utf8'))
}

test('report counts share compact units, rounding, and missing-value handling', () => {
  assert.equal(formatReportNumber(null), 'Unknown')
  assert.equal(formatReportNumber(null, '—'), '—')
  assert.equal(formatReportNumber(0), '0')
  assert.equal(formatReportNumber(687), '687')
  assert.equal(formatReportNumber(1_000), '1.00K')
  assert.equal(formatReportNumber(4_689), '4.69K')
  assert.equal(formatReportNumber(999_995), '1.00M')
  assert.equal(formatReportNumber(1_200_000), '1.20M')
  assert.equal(formatReportNumber(59_823_156.428571425), '59.82M')
  assert.equal(formatReportNumber(1_649_007_893), '1.65B')
  assert.equal(formatReportNumber(3_989_243_582), '3.99B')
  assert.equal(fullReportNumber(3_989_243_582), '3,989,243,582')
})

test('letters abbreviate explicit token counts without changing dates or unrelated numbers', () => {
  const text = '2026 年共用 3,989,243,582 个 Token。\nOn 2026-12-25, GPT-6.1 used 1200000 tokens in 83 days.'
  assert.equal(formatLetterTokens(text), '2026 年共用 3.99B 个 Token。\nOn 2026-12-25, GPT-6.1 used 1.20M tokens in 83 days.')
  const unchanged = '2026 → 2027 · build 12345 · 1.20M tokens · 32.6%'
  assert.equal(formatLetterTokens(unchanged), unchanged)
})

test('the letter specimen reconciles across all five V1 partitions, including leap years', () => {
  for (const year of [2026, 2028]) {
    const report = createLetterFixture(year)
    assert.ok(validateReport(report).ok)
    const data = toLetterData(report)
    assert.equal(data.year, year)
    assert.equal(data.partial, false)
    assert.equal(data.totalTokens, report.summary.tokens.totalTokens)
    assert.equal(data.activeDays, report.daily.length)
    assert.equal(data.longestStreak, report.activity.longestStreak)
    assert.equal(data.sessions, report.summary.sessions)
    assert.deepEqual(data.identity, resolveAnnualLevel(100_000_000))
    const distributions = [data.agents, data.models, data.hours, data.weekdays, data.months]
    assert.deepEqual(distributions.map(s => s.points.length), [4, 4, 24, 7, 12])
    for (const series of distributions) {
      assert.equal(series.partial, false)
      assert.equal(series.total, data.totalTokens)
      assert.ok(Math.abs(series.points.reduce((sum, p) => sum + p.share!, 0) - 1) < 1e-12)
    }
  }
})

test('All groups companions by product and models by ID, retaining audited input and cache totals', () => {
  const report = createLetterFixture(2026, 'all')
  const data = toLetterData(report)
  assert.equal(report.selection.mode, 'auto')
  assert.equal(report.summary.agentCount, 5)
  assert.deepEqual(data.companions, ['codex', 'claude', 'antigravity', 'grok'])
  assert.equal(data.agents.points.find(p => p.label === 'Antigravity')!.value, 31_684_721)
  assert.equal(data.models.points.find(p => p.label === 'Opus 4.6')!.value, 74_049_923)
  assert.deepEqual(data.unattributed, {})
  const { inputTokens, outputTokens, cachedReadTokens, cacheCreationTokens, reasoningTokens } = data.tokens
  assert.ok(inputTokens && outputTokens && cachedReadTokens && cacheCreationTokens)
  assert.equal(inputTokens + outputTokens, data.totalTokens)
  assert.ok(cachedReadTokens + cacheCreationTokens < inputTokens)
  assert.equal(reasoningTokens, null)
  assert.match(data.habit, /39\.2%.*9 pm and 3 am/)
})

test('single is a selected Codex report, not a filtered view of the combined totals', () => {
  const report = createLetterFixture(2026, 'single')
  const data = toLetterData(report)
  assert.equal(report.selection.mode, 'selected')
  assert.deepEqual(report.selection.selectedAgentIds, ['codex'])
  assert.deepEqual(data.companions, ['codex'])
  assert.equal(data.totalTokens, 69_582_026)
  assert.equal(data.models.points.length, 1)
  assert.equal(data.agents.points[0]!.share, 1)
  assert.equal(data.models.points[0]!.share, 1)
  assert.deepEqual(data.identity, resolveAnnualLevel(0))
})

test('missing observations, measured zero and overlapping unattributed amounts remain distinct', () => {
  const report = createLetterFixture(2026, 'missing')
  const data = toLetterData(report)
  assert.equal(data.partial, true)
  assert.deepEqual(data.identity, resolveAnnualLevel(100_000_000))
  assert.equal(data.tokens.inputTokens, null)
  assert.equal(data.tokens.cachedReadTokens, null)
  assert.equal(data.agents.points.find(p => p.label === 'Grok')!.value, null)
  assert.equal(data.months.points[5]!.value, null)
  assert.equal(data.hours.points[4]!.value, null)
  assert.equal(data.hours.points[5]!.value, 0)
  assert.deepEqual(data.unattributed, { model: 4_812_195, date: 4_812_195, hour: 4_812_195 })
  assert.equal(data.models.total! + data.unattributed.model!, data.totalTokens)
  assert.equal(data.months.total! + data.unattributed.date!, data.totalTokens)
  assert.equal(data.hours.total! + data.unattributed.hour!, data.totalTokens)
  assert.match(data.habit, /known hour/)
})

test('empty reports, unobserved axis positions and observed zeros stay distinct', () => {
  const empty = toLetterData(example('empty.valid'))
  assert.equal(empty.totalTokens, null)
  assert.equal(empty.sessions, null)
  assert.equal(empty.identity, null)
  assert.equal(empty.hours.total, null)
  assert.ok(empty.hours.points.every(p => p.value === null && p.share === null))
  const zero = toLetterData(example('zero.valid'))
  assert.equal(zero.totalTokens, 0)
  assert.deepEqual(zero.identity, resolveAnnualLevel(0))
  assert.equal(zero.activeDays, 1)
  assert.equal(zero.hours.points[0]!.value, null)
  assert.deepEqual(zero.hours.points[1], { label: '01', value: 0, share: null })
  assert.deepEqual(zero.hours.peaks, [])
  assert.equal(zero.weekdays.points.find(p => p.label === 'Thu')!.value, 0)
  assert.equal(zero.months.points[0]!.value, 0)
  assert.equal(zero.months.points[1]!.value, null)
})

test('partial V1 merges the same model across agents, keeps ties and uses per-axis denominators', () => {
  const data = toLetterData(example('multi-agent.valid'))
  assert.equal(data.partial, true)
  assert.deepEqual(data.identity, resolveAnnualLevel(0))
  assert.equal(data.totalTokens, 370)
  assert.equal(data.agents.total, 370)
  assert.equal(data.models.total, 290)
  assert.equal(data.models.points.length, 2)
  assert.equal(data.models.points[0]!.value, 170)
  assert.equal(data.models.points[0]!.share, 170 / 290)
  assert.equal(data.hours.total, 240)
  assert.deepEqual(data.unattributed, { model: 80, date: 80, hour: 130 })
  assert.deepEqual(data.companions, ['codex', 'claude'])
  assert.deepEqual(data.hours.peaks.map(p => [p.label, p.share]), [['01', 0.5], ['13', 0.5]])
  assert.equal(data.weekdays.total, 290)
  assert.equal(data.months.total, 290)
})

test('hourly token peaks are independent of event frequency', () => {
  const report = createLetterFixture()
  const [midnight, late] = [report.hourly[0]!, report.hourly[22]!]
  const events = midnight.activityEvents
  midnight.activityEvents = late.activityEvents
  late.activityEvents = events
  report.activity = deriveActivity(report.daily, report.hourly)
  assert.equal(report.activity.mostActiveHour, 0)
  assert.equal(toLetterData(report).hours.peaks[0]!.label, '22')
})

test('a model attribution gap can coexist with a complete annual token count', () => {
  const report = createLetterFixture()
  const removed = report.models.pop()!
  report.unattributed.models.push({ ...removed, modelId: 'unknown' })
  report.summary.modelCount--
  report.warnings.push({ code: 'UNKNOWN_MODEL', count: 1 })
  const data = toLetterData(report)
  assert.equal(data.partial, false)
  assert.equal(data.models.partial, true)
  assert.equal(data.models.total, data.totalTokens! - removed.tokens.totalTokens!)
  assert.equal(data.hours.partial, false)
  assert.deepEqual(data.identity, resolveAnnualLevel(100_000_000))
})

test('unknown and zero observations in a partial series preserve the known calendar subtotal', () => {
  const report = createLetterFixture(2026, 'missing')
  const january = toLetterData(report).months.points[0]!.value
  for (const rows of [report.daily, report.hourly]) {
    rows[2]!.tokens.totalTokens! += rows[0]!.tokens.totalTokens! + rows[1]!.tokens.totalTokens!
    rows[0]!.tokens.totalTokens = null
    rows[1]!.tokens.totalTokens = 0
  }
  report.activity = deriveActivity(report.daily, report.hourly)
  const data = toLetterData(report)
  assert.equal(data.partial, true)
  assert.equal(data.totalTokens, report.summary.tokens.totalTokens)
  assert.deepEqual(data.identity, resolveAnnualLevel(100_000_000))
  assert.deepEqual(data.hours.points[0], { label: '00', value: null, share: null })
  assert.deepEqual(data.hours.points[1], { label: '01', value: 0, share: 0 })
  assert.equal(data.months.partial, true)
  assert.equal(data.months.points[0]!.value, january)
})

test('a truncated collection window still uses its observed total for the title', () => {
  const early = createLetterFixture()
  early.metadata.endAt = early.metadata.collectedAt = '2026-12-31T23:59:59.999Z'
  assert.deepEqual(toLetterData(early).identity, resolveAnnualLevel(100_000_000))
})

test('a malformed or unreconciled payload cannot fall back to synthetic usage', () => {
  for (const name of ['privacy.invalid', 'accounting.invalid']) {
    assert.throws(() => toLetterData(example(name)), /INVALID_WRAPPED_REPORT/)
  }
})

test('inspecting the clock, calendar and rankings returns the plotted points', () => {
  const data = toLetterData(createLetterFixture())
  for (let hour = 0; hour < 24; hour++) {
    const angle = hour * Math.PI / 12
    const hit = observationAt(data, 221 + 70 * Math.sin(angle), 499 - 70 * Math.cos(angle))
    assert.equal(hit?.point, data.hours.points[hour])
  }
  assert.equal(observationAt(data, 221, 499)?.point, data.hours.peaks[0])
  assert.equal(observationAt(data, 535, 490)?.point, data.weekdays.points[2])
  assert.equal(observationAt(data, 656, 730)?.point, data.months.points[10])
  assert.equal(observationAt(data, 100, 215)?.point, data.agents.points[0])
  assert.equal(observationAt(data, 500, 240)?.point, data.models.points[1])
  assert.equal(observationAt(data, 400, 945), undefined)
  assert.equal(observationAt(toLetterData(example('multi-agent.valid')), 221, 499), undefined)
})

test('tiny known percentages, actual zero and unavailable shares use distinct labels', () => {
  assert.equal(part({ label: 'A', value: 1, share: .000001 }), '<0.1%')
  assert.equal(part({ label: 'B', value: 0, share: 0 }), '0%')
  assert.equal(part({ label: 'C', value: 0, share: null }), '0')
  assert.equal(part({ label: 'D', value: null, share: null }), '—')
})
