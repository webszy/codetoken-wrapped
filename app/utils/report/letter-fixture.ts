import { aggregateTokens, deriveActivity, sumCounts } from '../../../shared/wrapped/accounting.ts'
import { combinedAvailability } from '../../../shared/wrapped/coverage.ts'
import { metricKeys } from '../../../shared/wrapped/schema.ts'
import type { AgentCoverage, TokenCoverage, TokenMetrics, WrappedReportV1 } from '../../../shared/wrapped/schema.ts'

// Local design specimens. All observations, including the collection window, are fictitious.
// Antigravity CLI and IDE share one companion. IDE and Claude both use Opus.
const sources = [
  { agentId: 'codex', type: 'codex_usage_record', sessions: 512, modelId: 'gpt-5.4', total: 69_582_026, calls: 6612 },
  { agentId: 'claude-code', type: 'claude_messages', sessions: 381, modelId: 'claude-opus-4-6', total: 55_192_641, calls: 5180 },
  { agentId: 'antigravity-cli', type: 'antigravity_cli_sqlite', sessions: 76, modelId: 'gemini-2.5-pro', total: 12_827_439, calls: 1243 },
  { agentId: 'antigravity-ide', type: 'antigravity_ide_local', sessions: 94, modelId: 'claude-opus-4-6', total: 18_857_282, calls: 2006 },
  { agentId: 'grok-cli', type: 'grok_acp', sessions: 185, modelId: 'grok-4', total: 27_261_918, calls: 2219 },
] as const

function measured(totalTokens: number): TokenMetrics {
  const outputTokens = Math.round(totalTokens * 0.18)
  return {
    totalTokens, inputTokens: totalTokens - outputTokens, outputTokens,
    cachedReadTokens: Math.round(totalTokens * 0.51),
    cacheCreationTokens: Math.round(totalTokens * 0.08),
    reasoningTokens: null,
  }
}

// Round cumulative boundaries so both time partitions reconcile to the exact annual counts.
function distribute(total: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0)
  let cumulative = 0
  return weights.map((weight) => {
    const start = Math.round(total * cumulative / sum)
    cumulative += weight
    return Math.round(total * cumulative / sum) - start
  })
}

function calendar(year: number) {
  const seasons = [32, 48, 40, 62, 74, 53, 68, 58, 86, 74, 110, 89]
  const weekdays = [41, 76, 94, 125, 101, 70, 53]
  const days = []
  for (let day = 1; day <= 366; day++) {
    const date = new Date(Date.UTC(year, 0, day))
    if (date.getUTCFullYear() !== year) break
    const weekday = date.getUTCDay()
    const rest = day % 13 === 0 || (weekday === 0 && day % 2 === 0)
    if (rest && (day < 208 || day > 252)) continue
    const weight = seasons[date.getUTCMonth()]! * weekdays[weekday]!
    days.push({ date: date.toISOString().slice(0, 10), weight })
  }
  return days
}

function partition(placed: TokenMetrics, events: number, weights: number[], sparseHours = false) {
  const counts = distribute(events, weights)
  if (placed.inputTokens === null) {
    // One observed hour has unknown usage, another has an explicit zero.
    const totals = distribute(placed.totalTokens!, weights.map((w, i) => sparseHours && (i === 4 || i === 5) ? 0 : w))
    return totals.map((value, i) => ({
      activityEvents: counts[i]!,
      tokens: { ...aggregateTokens([]), totalTokens: sparseHours && i === 4 ? null : value },
    }))
  }
  const inputs = distribute(placed.inputTokens, weights)
  const outputs = distribute(placed.outputTokens!, weights)
  const reads = distribute(placed.cachedReadTokens!, weights)
  const writes = distribute(placed.cacheCreationTokens!, weights)
  return inputs.map((inputTokens, i) => ({
    activityEvents: counts[i]!,
    tokens: {
      totalTokens: inputTokens + outputs[i]!, inputTokens, outputTokens: outputs[i]!,
      cachedReadTokens: reads[i]!, cacheCreationTokens: writes[i]!, reasoningTokens: null,
    },
  }))
}

export type LetterScenario = 'all' | 'single' | 'missing'

export function createLetterFixture(year = 2026, scenario: LetterScenario = 'all'): WrappedReportV1 {
  const missing = scenario === 'missing'
  const single = scenario === 'single'
  const included = single ? [sources[0]] : sources
  const ids = included.map(row => row.agentId)
  const dates = calendar(year).filter(day => !missing || day.date.slice(5, 7) !== '06')
  const startAt = new Date(Date.UTC(year, 0, 1)).toISOString()
  const endAt = new Date(Date.UTC(year + 1, 0, 1)).toISOString()
  const bounds = {
    firstRecordAt: dates[0]!.date + 'T00:00:00.000Z',
    lastRecordAt: dates.at(-1)!.date + 'T23:59:59.000Z',
  }

  // The missing-data case has unmeasured Grok events and a separate Codex thread
  // with only a total. That total has neither a model nor a date/hour attribution.
  const thread = missing ? { ...aggregateTokens([]), totalTokens: 4_812_195 } : null
  const models = included.map(({ agentId, modelId, total, calls }) => ({
    agentId, modelId, modelRequests: calls,
    tokens: missing && agentId === 'grok-cli' ? aggregateTokens([]) : measured(total),
  }))
  const agents = included.map(({ agentId, sessions }, i) => {
    const { tokens, modelRequests } = models[i]!
    const hasThread = agentId === 'codex' && thread
    return {
      agentId, sessions,
      tokens: hasThread ? aggregateTokens([tokens, hasThread]) : { ...tokens },
      modelRequests: hasThread ? null : modelRequests,
      status: hasThread || tokens.totalTokens === null ? 'partial' as const : 'success' as const,
    }
  })
  const attempts: AgentCoverage[] = agents.map(({ agentId, status, tokens }, i) => {
    const hasThread = agentId === 'codex' && !!thread
    const tokenCoverage = {} as TokenCoverage
    for (const key of metricKeys) {
      tokenCoverage[key] = tokens[key] !== null ? 'complete' : hasThread && key !== 'reasoningTokens' ? 'partial' : 'none'
    }
    const records: AgentCoverage['sources'] = [{ type: included[i]!.type, ...bounds }]
    if (hasThread) records.push({ type: 'codex_threads', ...bounds })
    return {
      agentId, status, tokenCoverage, sources: records, ...bounds, omittedRecords: 0,
      timePrecision: hasThread ? 'mixed' : 'event',
      adapterVersion: agentId === 'codex' || agentId === 'claude-code' ? '1.0.0' : '1.0.1',
    }
  })
  const tokenCoverage = {} as TokenCoverage
  for (const key of metricKeys) tokenCoverage[key] = combinedAvailability(attempts, key)
  const activityEvents = models.reduce((sum, row) => sum + row.modelRequests, 0)
  const placed = aggregateTokens(models.map(row => row.tokens))
  const daily = partition(placed, activityEvents, dates.map(day => day.weight))
    .map((row, i) => ({ date: dates[i]!.date, ...row }))
  const hourly = partition(placed, activityEvents, [
    66, 41, 23, 12, 5, 4, 8, 16, 30, 48, 60, 51,
    38, 45, 63, 73, 56, 42, 28, 39, 68, 93, 124, 96,
  ], missing).map((row, hour) => ({ hour, ...row }))
  return {
    schemaVersion: '1.0.0',
    metadata: {
      year, timeZone: 'UTC', startAt, endAt, collectedAt: endAt, generatedAt: endAt,
      collectorVersion: '1.0.1', scope: 'current_device_available_history',
    },
    selection: {
      mode: single ? 'selected' : 'auto', selectedAgentIds: single ? ['codex'] : [],
      discoveredAgentIds: ids, includedAgentIds: [...ids],
    },
    coverage: {
      ...bounds, agents: attempts, tokenCoverage, omittedRecords: 0,
      status: missing ? 'partial' : 'success', timePrecision: missing ? 'mixed' : 'event',
    },
    summary: {
      tokens: aggregateTokens(agents.map(row => row.tokens)),
      modelRequests: sumCounts(agents.map(row => row.modelRequests)),
      sessions: sumCounts(agents.map(row => row.sessions)),
      agentCount: agents.length, modelCount: new Set(models.map(row => row.modelId)).size, activityEvents,
    },
    agents, models, daily, hourly,
    activity: deriveActivity(daily, hourly),
    unattributed: {
      models: thread ? [{ agentId: 'codex', modelId: 'unknown', tokens: thread, modelRequests: null }] : [],
      date: thread && { tokens: { ...thread }, activityEvents: 0 },
      hour: thread && { tokens: { ...thread }, activityEvents: 0 },
    },
    warnings: missing
      ? [{ code: 'PARTIAL_TOKEN_COVERAGE', count: 1 }, { code: 'UNKNOWN_MODEL', count: 1 }, { code: 'MISSING_TIMESTAMP', count: 1 }]
      : [],
  }
}
