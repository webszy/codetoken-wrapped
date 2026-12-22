import { aggregateTokens, deriveActivity, sumCounts } from '../../shared/wrapped/accounting.ts'
import { combinedAvailability, overallStatus } from '../../shared/wrapped/coverage.ts'
import { metricKeys } from '../../shared/wrapped/schema.ts'
import type { TokenCoverage, WarningCode, WrappedReportV1 } from '../../shared/wrapped/schema.ts'
import { attributeTime } from '../../shared/wrapped/time.ts'
import { bounds, modelParts } from './local.ts'
import type { Row } from './local.ts'
import type { Run } from './dispatch.ts'

type Usage = Pick<Row, 'tokens' | 'modelRequests'>
function usage(rows: Usage[], coverage?: TokenCoverage) {
  const tokens = aggregateTokens(rows.map(row => row.tokens))
  if (coverage) {
    for (const key of metricKeys) {
      if (key !== 'totalTokens' && coverage[key] !== 'complete') tokens[key] = null
    }
  }
  return { tokens, modelRequests: sumCounts(rows.map(row => row.modelRequests)) }
}

function append<K, T>(groups: Map<K, T[]>, key: K, value: T) {
  const rows = groups.get(key)
  if (rows) rows.push(value)
  else groups.set(key, [value])
}

function activity(rows: Row[]) {
  return {
    tokens: aggregateTokens(rows.map(row => row.tokens)),
    activityEvents: rows.filter(row => row.kind === 'response' || row.kind === 'turn').length,
  }
}

export function aggregate(run: Run): Omit<WrappedReportV1, 'schemaVersion' | 'metadata'> {
  const attempts = run.batches.map(batch => batch.coverage())
  const included = attempts.filter(row => row.status === 'success' || row.status === 'partial')
  const all = run.batches.flatMap(batch => batch.records)
  const tokenCoverage = {} as TokenCoverage
  for (const key of metricKeys) tokenCoverage[key] = combinedAvailability(included, key)
  const precisions = new Set(included.map(row => row.timePrecision))
  const agents: WrappedReportV1['agents'] = []
  const models: WrappedReportV1['models'] = []
  const unplaced: WrappedReportV1['unattributed'] = { models: [], date: null, hour: null }
  const days = new Map<string, Row[]>()
  const hours = new Map<number, Row[]>()
  const undated: Row[] = []
  const untimed: Row[] = []
  const counts = new Map<WarningCode, number>()
  for (const [i, batch] of run.batches.entries()) {
    for (const { code, count } of batch.warnings()) counts.set(code, (counts.get(code) ?? 0) + count)
    const { agentId, records } = batch
    const { status, tokenCoverage: fields } = attempts[i]!
    if (status !== 'success' && status !== 'partial') continue
    const sessions = new Set(records.map(row => row.identity.sessionId)).size
    agents.push({ agentId, status, sessions, ...usage(records, fields) })
    const groups = new Map<Row['modelId'], Usage[]>()
    const hasUnmeasuredSession = records.some(row => row.kind === 'session_only')
    for (const row of records) {
      if (row.kind === 'session_only') continue
      for (const part of modelParts.get(row) ?? [row]) append(groups, part.modelId, part)
      const point = attributeTime(row.time, run.window)
      if (!point.included) throw new Error('UNFILTERED_TIME')
      if (point.date === null) undated.push(row)
      else append(days, point.date, row)
      if (point.hour === null) untimed.push(row)
      else append(hours, point.hour, row)
    }
    for (const [modelId, parts] of groups) {
      const totals = usage(parts)
      // A session without usage can belong to any model. Its request count
      // is unknown and V1 has no model row for an unmeasured session.
      if (hasUnmeasuredSession) totals.modelRequests = null
      if (modelId === 'unknown') unplaced.models.push({ agentId, modelId, ...totals })
      else models.push({ agentId, modelId, ...totals })
    }
  }
  if (undated.length) unplaced.date = activity(undated)
  if (untimed.length) unplaced.hour = activity(untimed)
  const daily = [...days.keys()].sort().map(date => ({ date, ...activity(days.get(date)!) }))
  const hourly = [...hours.keys()].sort((a, b) => a - b).map(hour => ({ hour, ...activity(hours.get(hour)!) }))
  if (agents.length && Object.values(tokenCoverage).includes('partial') && !counts.has('PARTIAL_TOKEN_COVERAGE')) {
    counts.set('PARTIAL_TOKEN_COVERAGE', all.filter(row =>
      metricKeys.some(key => tokenCoverage[key] === 'partial' && row.tokens[key] === null)).length)
  }
  return {
    selection: {
      mode: run.selectedAgentIds.length ? 'selected' : 'auto', selectedAgentIds: run.selectedAgentIds,
      discoveredAgentIds: attempts.filter(row => row.status !== 'not_detected').map(row => row.agentId),
      includedAgentIds: agents.map(row => row.agentId),
    },
    coverage: {
      status: overallStatus(attempts), ...bounds(all), agents: attempts, tokenCoverage,
      omittedRecords: sumCounts(attempts.map(row => row.omittedRecords)),
      timePrecision: precisions.size > 1 ? 'mixed' : included[0]?.timePrecision ?? 'none',
    },
    summary: {
      ...usage(agents, tokenCoverage), sessions: sumCounts(agents.map(row => row.sessions)),
      modelCount: new Set(models.map(row => row.modelId)).size, agentCount: agents.length,
      activityEvents: all.filter(row => row.kind === 'response' || row.kind === 'turn').length,
    },
    agents, models, daily, hourly, activity: deriveActivity(daily, hourly), unattributed: unplaced,
    warnings: [...counts].map(([code, count]) => ({ code, count })),
  }
}
