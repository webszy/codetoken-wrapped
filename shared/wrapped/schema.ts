import * as z from 'zod'

// The registry belongs to this contract only. Never infer an agent from a model.
export const agentNames = {
  'codex': 'Codex',
  'claude-code': 'Claude',
  'antigravity-cli': 'Antigravity CLI',
  'antigravity-ide': 'Antigravity IDE',
  'grok-cli': 'Grok',
  'cursor': 'Cursor',
  'gemini-cli': 'Gemini CLI',
  'opencode': 'OpenCode',
} as const

export type AgentId = keyof typeof agentNames

export const sourceAgents = {
  codex_usage_record: 'codex',
  codex_token_count: 'codex',
  codex_threads: 'codex',
  claude_messages: 'claude-code',
  grok_acp: 'grok-cli',
  grok_headless: 'grok-cli',
  antigravity_cli_sqlite: 'antigravity-cli',
  antigravity_ide_local: 'antigravity-ide',
  cursor_local: 'cursor',
  gemini_cli_local: 'gemini-cli',
  opencode_local: 'opencode',
} as const satisfies Record<string, AgentId>

export type SourceType = keyof typeof sourceAgents

// Closed public vocabulary. Unrecognized values, including private aliases, stay local.
const knownModels = z.enum([
  'gpt-5', 'gpt-5-mini', 'gpt-5-codex', 'gpt-5.1', 'gpt-5.1-codex', 'gpt-5.1-codex-max',
  'gpt-5.1-codex-mini', 'gpt-5.2', 'gpt-5.2-codex', 'gpt-5.3-codex', 'gpt-5.3-codex-spark',
  'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.5', 'gpt-5.6-sol', 'gpt-5.6-terra',
  'gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna', 'gpt-6.1-sol', 'gpt-6.1-terra',
  'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.3-astra', 'codex-auto-review', 'o3', 'o4-mini',
  'claude-opus-4-5', 'claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-6', 'claude-sonnet-4-6',
  'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-3-pro-preview', 'grok-4', 'grok-code-fast-1',
])

export type ModelId = z.infer<typeof knownModels> | 'unknown'

export function publicModelId(value: unknown): ModelId {
  return knownModels.safeParse(value).data ?? 'unknown'
}

const definitions = z.registry<z.GlobalMeta>()
const agentId = z.enum(Object.keys(agentNames) as AgentId[]).register(definitions, { id: 'AgentId' })
const maxAgents = agentId.options.length
const maxModels = maxAgents * knownModels.options.length
const maxDays = 366
const agentList = z.array(agentId).max(maxAgents).register(definitions, { id: 'AgentList' })
const version = z.string().max(14).regex(/^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/)
  .register(definitions, { id: 'ReleaseVersion' })
export const instant = z.iso.datetime({ precision: 3 }).length(24).register(definitions, { id: 'Instant' })
export const localDate = z.iso.date().length(10).register(definitions, { id: 'LocalDate' })
export const timeZoneId = z.string().max(64).regex(/^(?:UTC|(?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)\/[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z][A-Za-z0-9_+-]*)?)$/)
const hour = z.int().min(0).max(23).register(definitions, { id: 'Hour' })
const count = z.int().nonnegative().register(definitions, { id: 'Count' })
const optionalCount = count.nullable().register(definitions, { id: 'NullableCount' })
const positive = z.int().positive().register(definitions, { id: 'PositiveCount' })

export const tokenMetricsSchema = z.strictObject({
  totalTokens: optionalCount,
  inputTokens: optionalCount,
  outputTokens: optionalCount,
  cachedReadTokens: optionalCount,
  cacheCreationTokens: optionalCount,
  reasoningTokens: optionalCount,
}).register(definitions, { id: 'TokenMetrics' })

export type TokenMetrics = z.infer<typeof tokenMetricsSchema>
export const metricKeys = tokenMetricsSchema.keyof().options

const availability = z.enum(['complete', 'partial', 'none']).register(definitions, { id: 'Availability' })
const tokenCoverage = z.strictObject({
  totalTokens: availability,
  inputTokens: availability,
  outputTokens: availability,
  cachedReadTokens: availability,
  cacheCreationTokens: availability,
  reasoningTokens: availability,
} satisfies Record<keyof TokenMetrics, typeof availability>).register(definitions, { id: 'TokenCoverage' })

const status = z.enum(['success', 'partial', 'no_data', 'not_detected', 'unsupported', 'error'])
  .register(definitions, { id: 'CoverageStatus' })
const recordBounds = {
  firstRecordAt: instant.nullable(),
  lastRecordAt: instant.nullable(),
}
const commonCoverage = {
  status,
  ...recordBounds,
  tokenCoverage,
  timePrecision: z.enum(['event', 'day', 'session', 'unknown', 'mixed', 'none'])
    .register(definitions, { id: 'TimePrecision' }),
  omittedRecords: optionalCount,
}
const source = z.strictObject({
  type: z.enum(Object.keys(sourceAgents) as SourceType[]),
  ...recordBounds,
})
const agentCoverage = z.strictObject({
  agentId,
  adapterVersion: version,
  sources: z.array(source).max(Object.keys(sourceAgents).length),
  ...commonCoverage,
}).register(definitions, { id: 'AgentCoverage' })

const usage = {
  tokens: tokenMetricsSchema,
  modelRequests: optionalCount,
}
const model = z.strictObject({ agentId, modelId: knownModels, ...usage })
const unknownModel = z.strictObject({ agentId, modelId: z.literal('unknown'), ...usage })
const unplaced = z.strictObject({ tokens: tokenMetricsSchema, activityEvents: count })
  .register(definitions, { id: 'UnattributedTime' })
const timed = { tokens: tokenMetricsSchema, activityEvents: positive }

const warningCode = z.enum([
  'PARTIAL_TOKEN_COVERAGE', 'UNKNOWN_MODEL', 'MISSING_TIMESTAMP', 'UNSUPPORTED_LOG_FORMAT',
  'INCOMPLETE_SESSION', 'CROSS_YEAR_SESSION', 'PARSE_ERROR', 'UNVERIFIED_USAGE', 'UNRESOLVED_DUPLICATE',
])
export type WarningCode = z.infer<typeof warningCode>

const reportSchema = z.strictObject({
  schemaVersion: z.literal('1.0.0'),
  metadata: z.strictObject({
    year: z.int().min(2000).max(2099),
    startAt: instant,
    endAt: instant,
    collectedAt: instant,
    generatedAt: instant,
    timeZone: timeZoneId,
    collectorVersion: version,
    scope: z.literal('current_device_available_history'),
  }),
  selection: z.strictObject({
    mode: z.enum(['selected', 'auto']),
    selectedAgentIds: agentList,
    discoveredAgentIds: agentList,
    includedAgentIds: agentList,
  }),
  coverage: z.strictObject({
    ...commonCoverage,
    agents: z.array(agentCoverage).max(maxAgents),
  }),
  summary: z.strictObject({
    ...usage,
    sessions: optionalCount,
    agentCount: z.int().min(0).max(maxAgents),
    modelCount: z.int().min(0).max(knownModels.options.length),
    activityEvents: count,
  }),
  agents: z.array(z.strictObject({
    agentId,
    ...usage,
    sessions: optionalCount,
    status: z.enum(['success', 'partial']),
  })).max(maxAgents),
  models: z.array(model).max(maxModels),
  daily: z.array(z.strictObject({ date: localDate, ...timed })).max(maxDays),
  hourly: z.array(z.strictObject({ hour, ...timed })).max(24),
  activity: z.strictObject({
    activeDays: z.int().min(0).max(maxDays),
    longestStreak: z.int().min(0).max(maxDays),
    peakDayTokens: optionalCount,
    peakDate: localDate.nullable(),
    mostActiveHour: hour.nullable(),
  }),
  unattributed: z.strictObject({
    models: z.array(unknownModel).max(maxAgents),
    date: unplaced.nullable(),
    hour: unplaced.nullable(),
  }),
  warnings: z.array(z.strictObject({ code: warningCode, count: positive })).max(warningCode.options.length),
})

export type WrappedReportV1 = z.infer<typeof reportSchema>
export type AgentCoverage = z.infer<typeof agentCoverage>
export type TokenCoverage = z.infer<typeof tokenCoverage>

export function wrappedReportJsonSchema() {
  return {
    ...z.toJSONSchema(reportSchema, { target: 'draft-07', metadata: definitions }),
    title: 'CodeToken Wrapped Report V1 (1.0.0)',
  }
}

// Guard JSON.parse input before validation. Zod skips __proto__ keys. Reject them
// explicitly, including on nested objects, and bound work on malformed arrays.
function isReportJson(value: unknown, depth = 0): boolean {
  if (value === null || typeof value !== 'object') return true
  if (depth > 8 || Object.hasOwn(value, '__proto__')) return false
  if (Array.isArray(value)) {
    return value.length <= Math.max(maxDays, maxModels) && value.every(item => isReportJson(item, depth + 1))
  }
  const prototype = Object.getPrototypeOf(value)
  return (prototype === Object.prototype || prototype === null)
    && Object.values(value).every(item => isReportJson(item, depth + 1))
}

export interface ValidationIssue {
  code: string
  path: string
}

export type ValidationResult =
  | { ok: true, report: WrappedReportV1 }
  | { ok: false, issues: ValidationIssue[] }

export function validateReportSchema(value: unknown): ValidationResult {
  if (!isReportJson(value)) return { ok: false, issues: [{ code: 'INVALID_JSON', path: '$' }] }
  const result = reportSchema.safeParse(value)
  if (result.success) return { ok: true, report: result.data }
  // Never echo values, unknown property names, raw messages or local IDs.
  return {
    ok: false,
    issues: result.error.issues.map(issue => ({ code: issue.code, path: ['$', ...issue.path].join('.') })),
  }
}
