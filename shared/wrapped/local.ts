import type { AgentCoverage, AgentId, ModelId, SourceType, TokenMetrics, WrappedReportV1 } from './schema.ts'
import type { UsageTime } from './time.ts'

// Ephemeral only. The adapter resolves aliases, copied histories and streaming
// revisions before yielding one final observation per accounting unit.
export interface LocalIdentity {
  originAgentId: AgentId
  sessionId: string | null
  requestId: string | null
  responseId: string | null
  eventId: string | null
}

interface LocalObservation {
  agentId: AgentId
  source: SourceType
  adapterVersion: string
  modelId: ModelId
  tokens: TokenMetrics
  identity: LocalIdentity
}

export type NormalizedUsageRecord = LocalObservation & (
  | { kind: 'response', time: UsageTime, modelRequests: 1 }
  | { kind: 'turn', time: UsageTime, modelRequests: number | null }
  | { kind: 'session_total' | 'session_only', time: Extract<UsageTime, { precision: 'session' }>, modelRequests: null }
)

export type AdapterWindow = Readonly<Pick<WrappedReportV1['metadata'], 'year' | 'timeZone' | 'startAt' | 'endAt'>>

export interface UsageAdapter {
  readonly agentId: AgentId
  readonly version: string
  read(window: AdapterWindow): AsyncIterable<NormalizedUsageRecord>
  coverage(): AgentCoverage
  warnings(): Readonly<WrappedReportV1['warnings']>
}

/** Final local guard only. Never choose a winner by file order or token amount. */
export function assertUniqueLocalUsage(records: Iterable<NormalizedUsageRecord>): void {
  const seen = new Set<string>()
  const sessions = new Map<string, 'detail' | 'fallback'>()
  const unresolvedSessions = new Set<AgentId>()
  const fallbackOrigins = new Set<AgentId>()
  for (const { kind, identity } of records) {
    const { originAgentId, sessionId } = identity
    const fallback = kind === 'session_total' || kind === 'session_only'
    if (sessionId) {
      const key = JSON.stringify([originAgentId, sessionId])
      const previous = sessions.get(key)
      if (previous && (fallback || previous === 'fallback')) throw new Error('OVERLAPPING_SESSION')
      sessions.set(key, fallback ? 'fallback' : 'detail')
    }
    if (fallback) {
      if (!sessionId) throw new Error('UNRESOLVED_DUPLICATE')
      fallbackOrigins.add(originAgentId)
      continue
    }
    if (!sessionId) unresolvedSessions.add(originAgentId)
    let identified = false
    for (const field of ['responseId', 'requestId', 'eventId'] as const) {
      if (!identity[field]) continue
      identified = true
      const key = JSON.stringify([originAgentId, field, identity[field]])
      if (seen.has(key)) throw new Error('DUPLICATE_USAGE')
      seen.add(key)
    }
    if (!identified) throw new Error('UNRESOLVED_DUPLICATE')
  }
  // A session-less response could be inside any fallback from that origin.
  for (const origin of unresolvedSessions) {
    if (fallbackOrigins.has(origin)) throw new Error('UNRESOLVED_DUPLICATE')
  }
}
