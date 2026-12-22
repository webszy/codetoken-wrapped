import { sumCounts } from './accounting.ts'
import { metricKeys, sourceAgents } from './schema.ts'
import type { AgentCoverage, TokenCoverage, TokenMetrics, WrappedReportV1 } from './schema.ts'

type Status = AgentCoverage['status']
type Bounds = Pick<AgentCoverage, 'firstRecordAt' | 'lastRecordAt'>
type Check = (condition: boolean, code: string, path: string) => void

function sameIds(left: string[], right: string[]) {
  return left.length === right.length && new Set(left).size === left.length
    && new Set(right).size === right.length && left.every(id => right.includes(id))
}

export function overallStatus(rows: AgentCoverage[]): Status {
  const has = (status: Status) => rows.some(row => row.status === status)
  if (has('partial')) return 'partial'
  if (has('success')) return has('error') || has('unsupported') ? 'partial' : 'success'
  if (has('error')) return 'error'
  if (has('unsupported')) return 'unsupported'
  return has('no_data') ? 'no_data' : 'not_detected'
}

export function combinedAvailability(rows: AgentCoverage[], key: keyof TokenMetrics) {
  if (rows.every(row => row.tokenCoverage[key] === 'none')) return 'none'
  if (key !== 'totalTokens' && rows.some(row => row.tokenCoverage.totalTokens === 'none')
    && rows.some(row => row.tokenCoverage.totalTokens !== 'none')) return 'partial'
  if (rows.every(row => row.tokenCoverage[key] === 'complete')) return 'complete'
  return 'partial'
}

function matchesAvailability(coverage: TokenCoverage, tokens: TokenMetrics | undefined) {
  return metricKeys.every((key) => {
    if (!tokens) return coverage[key] === 'none'
    const present = key === 'totalTokens' ? coverage[key] !== 'none' : coverage[key] === 'complete'
    return present === (tokens[key] !== null)
  })
}

function matchesBounds(bounds: Bounds, children: Bounds[]) {
  const starts = children.flatMap(row => row.firstRecordAt === null ? [] : [row.firstRecordAt])
  const ends = children.flatMap(row => row.lastRecordAt === null ? [] : [row.lastRecordAt])
  return bounds.firstRecordAt === (starts.sort()[0] ?? null)
    && bounds.lastRecordAt === (ends.sort().at(-1) ?? null)
}

export function checkCoverage(report: WrappedReportV1, check: Check) {
  const { metadata, coverage, selection, agents, summary } = report
  const attempts = coverage.agents
  const selected = selection.selectedAgentIds
  const detected = attempts.filter(row => row.status !== 'not_detected')
  const included = attempts.filter(row => row.status === 'success' || row.status === 'partial')
  const ids = attempts.map(row => row.agentId)
  const validSelection = selected.length === 1 || sameIds(selected, ['antigravity-cli', 'antigravity-ide'])
  check(selection.mode === 'auto' ? !selected.length : validSelection && sameIds(selected, ids),
    'SELECTION_SCOPE', '$.selection.selectedAgentIds')
  check(new Set(ids).size === ids.length, 'DUPLICATE', '$.coverage.agents')
  check(sameIds(selection.discoveredAgentIds, detected.map(row => row.agentId)),
    'DISCOVERY_MISMATCH', '$.selection.discoveredAgentIds')
  check(sameIds(selection.includedAgentIds, included.map(row => row.agentId))
    && sameIds(selection.includedAgentIds, agents.map(row => row.agentId)),
  'INCLUSION_MISMATCH', '$.selection.includedAgentIds')

  for (const [i, row] of attempts.entries()) {
    const path = `$.coverage.agents.${i}`
    const agent = agents.find(agent => agent.agentId === row.agentId)
    check(agent ? row.status === agent.status : row.timePrecision === 'none' && row.firstRecordAt === null,
      'COVERAGE_STATUS', path)
    check(matchesAvailability(row.tokenCoverage, agent?.tokens), 'FIELD_COVERAGE', path + '.tokenCoverage')
    if (agent) {
      check(row.sources.length > 0 && row.timePrecision !== 'none', 'MISSING_SOURCE', path)
      check(metricKeys.some(key => agent.tokens[key] !== null) || (agent.sessions ?? 0) > 0 || (agent.modelRequests ?? 0) > 0,
        'MISSING_OBSERVATION', path)
      if ((row.omittedRecords ?? 0) > 0) {
        check(!Object.values(row.tokenCoverage).includes('complete'), 'FIELD_COVERAGE', path + '.tokenCoverage')
      }
      if (row.sources.length === 1 && row.sources[0]?.type === 'codex_threads') {
        check(row.timePrecision === 'session' && agent.modelRequests === null
          && metricKeys.every(key => key === 'totalTokens' || agent.tokens[key] === null),
        'INVALID_FALLBACK', path)
      }
    }
    if (row.status === 'success') {
      check(row.tokenCoverage.totalTokens === 'complete' && row.omittedRecords === 0, 'FALSE_SUCCESS', path)
    }
    if (row.status === 'not_detected') check(!row.sources.length, 'UNEXPECTED_SOURCE', path)
    if (row.timePrecision === 'event') check(row.firstRecordAt !== null, 'MISSING_BOUNDS', path)
    if (row.timePrecision === 'unknown' || row.timePrecision === 'day') {
      check(row.firstRecordAt === null, 'FALSE_PRECISION', path)
    }
    const types = row.sources.map(source => source.type)
    check(new Set(types).size === types.length && types.every(type => sourceAgents[type] === row.agentId),
      'INVALID_SOURCE', path + '.sources')
    for (const source of row.sources) {
      const { firstRecordAt: start, lastRecordAt: end } = source
      check((start === null && end === null) || (start !== null && end !== null
        && metadata.startAt <= start && start <= end && end < metadata.endAt), 'SOURCE_TIME', path + '.sources')
    }
    check(matchesBounds(row, row.sources), 'BOUNDS_MISMATCH', path)
  }

  check(coverage.status === overallStatus(attempts), 'COVERAGE_STATUS', '$.coverage.status')
  check(matchesBounds(coverage, attempts), 'BOUNDS_MISMATCH', '$.coverage')
  const precisions = new Set(included.map(row => row.timePrecision))
  const precision = precisions.size > 1 ? 'mixed' : included[0]?.timePrecision ?? 'none'
  check(coverage.timePrecision === precision, 'TIME_PRECISION', '$.coverage.timePrecision')
  check(coverage.omittedRecords === sumCounts(attempts.map(row => row.omittedRecords)),
    'OMISSIONS_MISMATCH', '$.coverage.omittedRecords')
  check(matchesAvailability(coverage.tokenCoverage, summary.tokens)
    && metricKeys.every(key => coverage.tokenCoverage[key] === combinedAvailability(included, key)),
  'FIELD_COVERAGE', '$.coverage.tokenCoverage')
}
