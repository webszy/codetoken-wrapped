import { aggregateTokens, deriveActivity, sumCounts, validTokenMetrics } from './accounting.ts'
import { checkCoverage } from './coverage.ts'
import { metricKeys, validateReportSchema } from './schema.ts'
import type { TokenCoverage, TokenMetrics, ValidationIssue, ValidationResult, WrappedReportV1 } from './schema.ts'
import { attributeTime, lastLocalDate, reportWindow } from './time.ts'

type Check = (condition: boolean, code: string, path: string) => void
type Usage = { tokens: TokenMetrics, modelRequests: number | null }

function checkPeriod(report: WrappedReportV1, check: Check) {
  const { metadata, coverage, daily, hourly, unattributed } = report
  let window
  try {
    window = reportWindow(metadata)
  }
  catch (error) {
    if (!(error instanceof RangeError)) throw error
    check(false, 'INVALID_PERIOD', '$.metadata')
    return
  }
  check(metadata.startAt === window.startAt && metadata.endAt === window.endAt
    && metadata.generatedAt >= metadata.collectedAt, 'INVALID_PERIOD', '$.metadata')
  const lastDay = lastLocalDate(window)
  check(daily.every(row => row.date.startsWith(metadata.year + '-') && row.date <= lastDay),
    'DAY_OUTSIDE_PERIOD', '$.daily')

  const precision = coverage.timePrecision
  const dates = daily.map(row => row.date).sort()
  // An exact event from any agent must appear in both distributions,
  // even when other agents contribute session totals or day-only data.
  for (const agent of coverage.agents) {
    if (agent.timePrecision !== 'event') continue
    for (const at of [agent.firstRecordAt, agent.lastRecordAt]) {
      if (!at) continue
      const point = attributeTime({ precision: 'event', at }, window)
      check(point.included && point.date !== null && dates.includes(point.date)
        && hourly.some(row => row.hour === point.hour), 'EVENT_BOUNDS', '$.coverage.agents')
    }
  }
  if (precision === 'event') {
    check(!unattributed.date && !unattributed.hour && daily.length > 0 && hourly.length > 0,
      'EVENT_PRECISION', '$.unattributed')
    for (const [at, expectedDate] of [[coverage.firstRecordAt, dates[0]], [coverage.lastRecordAt, dates.at(-1)]] as const) {
      if (!at) continue
      const point = attributeTime({ precision: 'event', at }, window)
      check(point.included && point.date === expectedDate, 'EVENT_BOUNDS', '$.coverage')
    }
  }
  if (precision === 'day') check(!unattributed.date && daily.length > 0, 'DAY_PRECISION', '$.daily')
  const canTime = coverage.agents.some(row => row.timePrecision === 'event' || row.timePrecision === 'mixed')
  const canDate = canTime || coverage.agents.some(row => row.timePrecision === 'day')
  check((canTime && coverage.firstRecordAt !== null) || !hourly.length, 'FALSE_PRECISION', '$.hourly')
  check(canDate || !daily.length, 'FALSE_PRECISION', '$.daily')
  if (unattributed.date) {
    const byHour = unattributed.hour
    const byDate = unattributed.date
    check(!!byHour && byHour.activityEvents >= byDate.activityEvents
      && metricKeys.every(key => byDate.tokens[key] === null
        || (byHour.tokens[key] === null ? key !== 'totalTokens' : byHour.tokens[key] >= byDate.tokens[key])),
    'UNATTRIBUTED_SUBSET', '$.unattributed')
  }
}

function checkPartition(total: TokenMetrics, parts: TokenMetrics[], coverage: TokenCoverage, path: string, check: Check) {
  const aggregate = aggregateTokens(parts)
  for (const key of metricKeys) {
    // A session with no usage evidence contributes no model or calendar row.
    // Even a fully populated calendar can therefore be a partial breakdown.
    const partialSplit = key !== 'totalTokens' && coverage[key] === 'partial'
    check(total[key] === (partialSplit ? null : aggregate[key]), 'TOKEN_MISMATCH', path + '.' + key)
    if (coverage[key] === 'none') {
      check(parts.every(part => part[key] === null), 'FIELD_COVERAGE', path + '.' + key)
    }
  }
  check(coverage.totalTokens !== 'complete' || parts.every(part => part.totalTokens !== null),
    'FIELD_COVERAGE', path + '.totalTokens')
}

function checkRequests(total: Usage, parts: Usage[], path: string, check: Check) {
  const counts = parts.map(row => row.modelRequests)
  const exact = sumCounts(counts)
  const known = sumCounts(counts, true)
  // A verified call count may survive a missing model-level breakdown.
  check(exact === null
    ? total.modelRequests === null || (parts.length > 0 && total.modelRequests >= (known ?? 0))
    : total.modelRequests === exact, 'REQUEST_MISMATCH', path)
}

function checkDistributions(report: WrappedReportV1, check: Check) {
  const { summary, agents, models, daily, hourly, unattributed } = report
  const allModels = [...models, ...unattributed.models]
  const unique = (keys: (string | number)[], path: string) => check(new Set(keys).size === keys.length, 'DUPLICATE', path)
  unique(allModels.map(row => row.agentId + '/' + row.modelId), '$.models')
  unique(daily.map(row => row.date), '$.daily')
  unique(hourly.map(row => row.hour), '$.hourly')
  unique(report.warnings.map(row => row.code), '$.warnings')

  check(summary.agentCount === agents.length, 'AGENT_COUNT', '$.summary.agentCount')
  check(summary.modelCount === new Set(models.map(row => row.modelId)).size, 'MODEL_COUNT', '$.summary.modelCount')
  check(summary.sessions === sumCounts(agents.map(row => row.sessions)), 'SESSION_COUNT', '$.summary.sessions')
  check(summary.modelRequests === sumCounts(agents.map(row => row.modelRequests)), 'REQUEST_MISMATCH', '$.summary.modelRequests')
  checkPartition(summary.tokens, agents.map(row => row.tokens), report.coverage.tokenCoverage, '$.agents', check)
  check(allModels.every(row => agents.some(agent => agent.agentId === row.agentId)),
    'UNKNOWN_AGENT', '$.models')
  check(allModels.every(row => (row.modelRequests ?? 0) > 0 || metricKeys.some(key => row.tokens[key] !== null)),
    'MISSING_OBSERVATION', '$.models')
  for (const [i, agent] of agents.entries()) {
    const rows = allModels.filter(row => row.agentId === agent.agentId)
    const coverage = report.coverage.agents.find(row => row.agentId === agent.agentId)
    if (!coverage) continue // Already reported as a selection mismatch.
    checkPartition(agent.tokens, rows.map(row => row.tokens), coverage.tokenCoverage, `$.agents.${i}.models`, check)
    checkRequests(agent, rows, `$.agents.${i}.modelRequests`, check)
  }

  const byDate = unattributed.date ? [...daily, unattributed.date] : daily
  const byHour = unattributed.hour ? [...hourly, unattributed.hour] : hourly
  for (const [name, rows] of [['daily', byDate], ['hourly', byHour]] as const) {
    checkPartition(summary.tokens, rows.map(row => row.tokens), report.coverage.tokenCoverage, '$.' + name, check)
    check(summary.activityEvents === (sumCounts(rows.map(row => row.activityEvents)) ?? 0),
      'ACTIVITY_COUNT', '$.' + name)
  }
  const expected = deriveActivity(daily, hourly)
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    check(report.activity[key] === expected[key], 'ACTIVITY_MISMATCH', '$.activity.' + key)
  }

  check(validTokenMetrics(summary.tokens), 'INVALID_METRICS', '$.summary.tokens')
  for (const [name, rows] of Object.entries({ agents, models: allModels, daily: byDate, hourly: byHour })) {
    rows.forEach((row, i) => check(validTokenMetrics(row.tokens), 'INVALID_METRICS', `$.${name}.${i}.tokens`))
  }
}

function checkWarnings(report: WrappedReportV1, check: Check) {
  const { warnings, coverage, unattributed, agents } = report
  const codes = new Set(warnings.map(row => row.code))
  const incomplete = agents.length && (coverage.tokenCoverage.totalTokens !== 'complete'
    || Object.values(coverage.tokenCoverage).includes('partial'))
  check(!incomplete || codes.has('PARTIAL_TOKEN_COVERAGE'), 'MISSING_WARNING', '$.warnings')
  check(!unattributed.models.length || codes.has('UNKNOWN_MODEL'), 'MISSING_WARNING', '$.warnings')
  check(!unattributed.hour || codes.has('MISSING_TIMESTAMP'), 'MISSING_WARNING', '$.warnings')
  check(!coverage.agents.some(row => row.status === 'unsupported') || codes.has('UNSUPPORTED_LOG_FORMAT'),
    'MISSING_WARNING', '$.warnings')
  if (!agents.length) {
    check(!unattributed.date && !unattributed.hour && !report.daily.length && !report.hourly.length,
      'EMPTY_REPORT', '$.unattributed')
  }
}

/** Operates on a structurally validated V1 report. No I/O, mutation or repair. */
export function checkReportConsistency(report: WrappedReportV1): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const check: Check = (condition, code, path) => {
    if (!condition) issues.push({ code, path })
  }
  try {
    checkCoverage(report, check)
    checkPeriod(report, check)
    checkDistributions(report, check)
    checkWarnings(report, check)
  }
  catch (error) {
    if (!(error instanceof RangeError)) throw error
    issues.push({ code: 'INVALID_COUNT', path: '$' })
  }
  return issues
}

export function validateReport(value: unknown): ValidationResult {
  const result = validateReportSchema(value)
  if (!result.ok) return result
  const issues = checkReportConsistency(result.report)
  return issues.length ? { ok: false, issues } : result
}
