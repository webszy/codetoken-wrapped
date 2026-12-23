import { homedir } from 'node:os'
import { join } from 'node:path'
import { aggregateTokens } from '../../shared/wrapped/accounting.ts'
import { instant, localDate, metricKeys, publicModelId } from '../../shared/wrapped/schema.ts'
import { attributeTime, reportWindow } from '../../shared/wrapped/time.ts'
import type { AgentCoverage, AgentId, SourceType, TokenCoverage, TokenMetrics, WarningCode, WrappedReportV1 } from '../../shared/wrapped/schema.ts'
import type { AdapterWindow, LocalIdentity, NormalizedUsageRecord, UsageAdapter } from '../../shared/wrapped/local.ts'

export type Row = NormalizedUsageRecord
export type ModelPart = Pick<Row, 'modelId' | 'tokens' | 'modelRequests'>
// Optional, verified subdivisions of a single turn, never extra events.
export const modelParts = new WeakMap<Row, ModelPart[]>()
type Warnings = WrappedReportV1['warnings']
export interface Options {
  home?: string
  env?: NodeJS.ProcessEnv
  year?: number
  timeZone?: string
  collectedAt?: string
}

export function windowFor(options: Options = {}): AdapterWindow {
  const year = options.year ?? 2026
  const timeZone = options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const collectedAt = options.collectedAt ?? new Date().toISOString()
  return { year, ...reportWindow({ year, timeZone, collectedAt }) }
}

export function rootFor(options: Options, variable: string, ...parts: string[]) {
  // Explicit test homes must not accidentally inherit real agent directories.
  const env = options.env ?? (options.home ? {} : process.env)
  return env[variable] || join(options.home ?? homedir(), ...parts)
}

export function id(value: unknown) {
  return typeof value === 'string' && value.length <= 512 && value.trim() ? value : null
}

export function time(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return null
  if (!localDate.safeParse(value.slice(0, 10)).success) return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

export function epoch(value: unknown, ms = false) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null
  const date = new Date(ms ? value : value * 1000)
  return Number.isFinite(date.valueOf()) && instant.safeParse(date.toISOString()).success ? date.toISOString() : null
}

export function identity(agentId: AgentId, sessionId: string, fields: Partial<LocalIdentity> = {}): LocalIdentity {
  return { originAgentId: agentId, sessionId, eventId: null, requestId: null, responseId: null, ...fields }
}

export function tokenAvailability(rows: Row[], incomplete: boolean): TokenCoverage {
  const fields = {} as TokenCoverage
  const totals = aggregateTokens(rows.map(row => row.tokens))
  for (const key of metricKeys) {
    // aggregateTokens intentionally returns a verified subtotal even if
    // some rows have no total. The coverage of that subtotal is partial.
    fields[key] = !incomplete && totals[key] !== null && rows.every(row => row.tokens[key] !== null) ? 'complete'
      : rows.some(row => row.tokens[key] !== null) ? 'partial' : 'none'
  }
  return fields
}

export function bounds(records: Row[]) {
  let firstRecordAt: string | null = null
  let lastRecordAt: string | null = null
  for (const { time } of records) {
    const start = time.precision === 'event' ? time.at : time.precision === 'session' ? time.startedAt : null
    const end = time.precision === 'event' ? time.at : time.precision === 'session' ? time.endedAt : null
    if (start && (!firstRecordAt || start < firstRecordAt)) firstRecordAt = start
    if (end && (!lastRecordAt || end > lastRecordAt)) lastRecordAt = end
  }
  return { firstRecordAt, lastRecordAt }
}

export class Collection {
  readonly agentId: AgentId
  readonly version: string
  readonly window: AdapterWindow
  readonly records: Row[] = []
  readonly sessions = new Set<string>()
  readonly sources = new Set<SourceType>()
  readonly problems = new Map<WarningCode, number>()
  detected = false
  duplicates = 0
  omitted = 0
  incomplete = false

  constructor(adapter: Pick<UsageAdapter, 'agentId' | 'version'>, window: AdapterWindow) {
    this.agentId = adapter.agentId
    this.version = adapter.version
    this.window = window
  }

  warn(code: WarningCode) {
    this.problems.set(code, (this.problems.get(code) ?? 0) + 1)
  }

  skip(code: WarningCode, unknownCount = false) {
    this.warn(code)
    this.omitted++
    if (unknownCount) this.incomplete = true
  }

  add(row: Row) {
    const t = row.time
    if (t.precision === 'event') {
      if (!instant.safeParse(t.at).success) return this.skip('MISSING_TIMESTAMP')
      if (t.at < this.window.startAt || t.at >= this.window.endAt) return
    }
    else {
      const point = attributeTime(t, this.window)
      if (!point.included) {
        if (point.warning) this.skip(point.warning)
        return
      }
    }
    this.sources.add(row.source)
    this.records.push(row)
  }

  response(source: SourceType, key: LocalIdentity, at: string | null, model: unknown, tokens: TokenMetrics) {
    if (!at) return this.skip('MISSING_TIMESTAMP')
    this.add({
      agentId: this.agentId, adapterVersion: this.version, source, identity: key,
      kind: 'response', time: { precision: 'event', at }, modelId: publicModelId(model), modelRequests: 1, tokens,
    })
  }

  coverage(): AgentCoverage {
    const rows = this.records
    const kinds = new Set(rows.map(row => row.time.precision))
    const tokenCoverage = tokenAvailability(rows, this.omitted > 0)
    const partial = this.omitted || Object.values(tokenCoverage).includes('partial')
      || tokenCoverage.totalTokens !== 'complete' || rows.some(row => row.time.precision !== 'event')
    const status = rows.length ? (partial ? 'partial' : 'success')
      : !this.detected ? 'not_detected' : this.problems.has('UNSUPPORTED_LOG_FORMAT') ? 'unsupported'
          : this.problems.has('PARSE_ERROR') || this.problems.has('UNVERIFIED_USAGE') ? 'error' : 'no_data'
    return {
      agentId: this.agentId, adapterVersion: this.version, status, ...bounds(rows),
      sources: [...this.sources].sort().map(type => ({ type, ...bounds(rows.filter(row => row.source === type)) })),
      timePrecision: kinds.size > 1 ? 'mixed' : rows[0]?.time.precision ?? 'none',
      tokenCoverage, omittedRecords: this.incomplete ? null : this.omitted,
    }
  }

  warnings(): Warnings {
    const counts = new Map(this.problems)
    const coverage = this.coverage().tokenCoverage
    if (this.records.length && (coverage.totalTokens !== 'complete' || Object.values(coverage).includes('partial'))) {
      const gaps = this.records.filter(row => row.tokens.totalTokens === null
        || metricKeys.some(key => coverage[key] === 'partial' && row.tokens[key] === null))
      counts.set('PARTIAL_TOKEN_COVERAGE', Math.max(1, gaps.length + this.omitted))
    }
    for (const row of this.records) {
      if (row.kind === 'session_only') continue
      if ((modelParts.get(row) ?? [row]).some(part => part.modelId === 'unknown')) {
        counts.set('UNKNOWN_MODEL', (counts.get('UNKNOWN_MODEL') ?? 0) + 1)
      }
      if (row.time.precision !== 'event') counts.set('MISSING_TIMESTAMP', (counts.get('MISSING_TIMESTAMP') ?? 0) + 1)
    }
    return [...counts].map(([code, count]) => ({ code, count }))
  }
}

export abstract class LocalAdapter implements UsageAdapter {
  abstract readonly agentId: AgentId
  readonly version: string = '1.0.0'
  readonly options: Options
  private last?: Collection

  constructor(options: Options = {}) {
    this.options = options
  }

  abstract detect(): Promise<boolean>
  protected abstract scan(batch: Collection): Promise<void>

  async collect(window = windowFor(this.options)) {
    const batch = new Collection(this, window)
    this.last = batch
    try {
      batch.detected = await this.detect()
      if (batch.detected) await this.scan(batch)
    }
    catch {
      batch.detected = true
      batch.skip('PARSE_ERROR', true)
    }
    return batch
  }

  async *read(window: AdapterWindow) {
    yield* (await this.collect(window)).records
  }

  coverage() {
    if (!this.last) throw new Error('READ_FIRST')
    return this.last.coverage()
  }

  warnings() {
    return this.last?.warnings() ?? []
  }
}
