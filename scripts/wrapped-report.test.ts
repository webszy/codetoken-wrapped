// All examples are synthetic protocol data. They do not test any real agent parser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import Ajv from 'ajv'
import { aggregateTokens } from '../shared/wrapped/accounting.ts'
import { checkReportConsistency, validateReport } from '../shared/wrapped/consistency.ts'
import { metricKeys, validateReportSchema, wrappedReportJsonSchema } from '../shared/wrapped/schema.ts'
import type { TokenCoverage, WrappedReportV1 } from '../shared/wrapped/schema.ts'

function json(path: string): unknown {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
}

const artifact = json('../shared/wrapped/report-v1.schema.json') as object
const ajv = new Ajv({ format: 'full', ownProperties: true })
const matchesSchema = ajv.compile(artifact)
const example = (name: string) => json(`./fixtures/wrapped/synthetic-${name}.json`)

function valid(name: 'multi-agent' | 'zero' | 'empty') {
  const result = validateReport(example(name + '.valid'))
  assert.ok(result.ok)
  return result.report
}

function expectSchemaError(value: unknown) {
  assert.equal(matchesSchema(value), false)
  const result = validateReportSchema(value)
  assert.equal(result.ok, false)
  assert.equal(validateReport(value).ok, false)
  assert.ok(!JSON.stringify(result).includes('PRIVATE'))
}

function expectMismatch(report: WrappedReportV1, code: string) {
  assert.equal(matchesSchema(report), true)
  assert.ok(validateReportSchema(report).ok)
  const issues = checkReportConsistency(report)
  assert.ok(issues.some(issue => issue.code === code), JSON.stringify(issues))
  assert.deepEqual(validateReport(report), { ok: false, issues })
}

test('generated draft-07 schema matches the runtime definition, closes every object and bounds every array', () => {
  assert.deepEqual(artifact, JSON.parse(JSON.stringify(wrappedReportJsonSchema())))
  assert.ok(ajv.validateSchema(artifact))
  function visit(node: unknown) {
    if (!node || typeof node !== 'object') return
    const schema = node as Record<string, unknown>
    if (schema.type === 'object') {
      assert.equal(schema.additionalProperties, false)
      assert.deepEqual(schema.required, Object.keys(schema.properties as object))
    }
    if (schema.type === 'array') assert.ok(Number.isSafeInteger(schema.maxItems))
    if (schema.type === 'integer') assert.ok(Number.isSafeInteger(schema.maximum))
    if (schema.type === 'string') assert.ok(schema.enum || schema.const || (schema.maxLength && schema.pattern))
    for (const child of Object.values(node)) visit(child)
  }
  visit(artifact)
})

test('synthetic valid reports pass both validators, unchanged', () => {
  for (const name of ['multi-agent', 'zero', 'empty']) {
    const value = example(name + '.valid')
    assert.equal(matchesSchema(value), true)
    assert.deepEqual(validateReportSchema(value), { ok: true, report: value })
    assert.deepEqual(validateReport(value), { ok: true, report: value })
  }
})

test('synthetic failures distinguish unknown private fields from impossible accounting', () => {
  expectSchemaError(example('privacy.invalid'))
  const result = validateReportSchema(example('accounting.invalid'))
  assert.ok(result.ok)
  expectMismatch(result.report, 'TOKEN_MISMATCH')
})

test('auto discovers beyond the homepage, keeps model pairs separate, and counts each day once', () => {
  const report = valid('multi-agent')
  assert.equal(report.selection.mode, 'auto')
  assert.ok(report.selection.includedAgentIds.includes('opencode'))
  assert.deepEqual(report.models.filter(row => row.modelId === 'gpt-5').map(row => row.agentId), ['codex', 'opencode'])
  assert.equal(report.summary.modelCount, 2)
  assert.equal(report.summary.agentCount, 3)
  assert.equal(report.summary.sessions, 4)
  assert.equal(report.summary.modelRequests, null)
  assert.equal(report.activity.activeDays, 2)
  assert.equal(report.activity.longestStreak, 2)
  assert.equal(report.activity.peakDayTokens, 240)
  assert.equal(report.activity.mostActiveHour, 1)
  assert.equal(report.summary.tokens.totalTokens, 370)
  assert.equal(report.summary.tokens.inputTokens, null)
  assert.equal(report.unattributed.models[0]!.tokens.totalTokens, 80)
  assert.equal(report.unattributed.date!.tokens.totalTokens, 80)
  assert.equal(report.unattributed.hour!.tokens.totalTokens, 130)
})

test('selected not installed, detected without records, unsupported and error are distinct from measured zero', () => {
  for (const status of ['not_detected', 'no_data', 'unsupported', 'error'] as const) {
    const report = valid('empty')
    report.coverage.status = report.coverage.agents[0]!.status = status
    if (status !== 'not_detected') report.selection.discoveredAgentIds = ['grok-cli']
    if (status === 'unsupported') report.warnings.push({ code: 'UNSUPPORTED_LOG_FORMAT', count: 1 })
    if (status === 'error') report.warnings.push({ code: 'PARSE_ERROR', count: 1 })
    assert.ok(validateReport(report).ok)
    assert.equal(report.summary.tokens.totalTokens, null)
    report.summary.tokens.totalTokens = 0
    expectMismatch(report, 'TOKEN_MISMATCH')
  }
  const zero = valid('zero')
  assert.equal(zero.summary.tokens.totalTokens, 0)
  assert.equal(zero.summary.agentCount, 1)
  assert.equal(zero.summary.modelRequests, 1)
  assert.equal(zero.activity.peakDayTokens, 0)
})

test('selected scope permits Antigravity CLI + IDE but rejects unrelated sources and hidden probes', () => {
  const empty = valid('empty')
  const original = empty.coverage.agents[0]!
  empty.selection.selectedAgentIds = ['antigravity-cli', 'antigravity-ide']
  empty.coverage.agents = empty.selection.selectedAgentIds.map(agentId => ({ ...original, agentId }))
  assert.ok(validateReport(empty).ok)
  empty.coverage.agents.push(original)
  expectMismatch(empty, 'SELECTION_SCOPE')
  empty.selection.selectedAgentIds.push('grok-cli')
  expectMismatch(empty, 'SELECTION_SCOPE')
  const report = valid('multi-agent')
  report.selection.selectedAgentIds.push('codex')
  expectMismatch(report, 'SELECTION_SCOPE')
  report.selection.mode = 'selected'
  expectMismatch(report, 'SELECTION_SCOPE')
})

test('session-only and unavailable tokens preserve evidence without fabricated requests, days or hours', () => {
  const report = valid('zero')
  const none = valid('empty')
  const agent = report.agents[0]!
  const coverage = report.coverage.agents[0]!
  const coverageFields: TokenCoverage = { ...none.coverage.tokenCoverage, totalTokens: 'complete' }
  report.coverage.timePrecision = coverage.timePrecision = 'session'
  report.coverage.status = coverage.status = agent.status = 'partial'
  coverage.sources[0]!.type = 'codex_threads'
  report.coverage.tokenCoverage = coverage.tokenCoverage = coverageFields
  report.summary.modelRequests = agent.modelRequests = null
  const tokens = { ...aggregateTokens([]), totalTokens: 80 }
  report.summary.tokens = agent.tokens = tokens
  report.models = []
  report.summary.modelCount = 0
  report.unattributed.models = [{ agentId: 'codex', modelId: 'unknown', tokens, modelRequests: null }]
  report.unattributed.date = report.unattributed.hour = { tokens, activityEvents: 0 }
  report.daily = []
  report.hourly = []
  report.activity = none.activity
  report.summary.activityEvents = 0
  report.warnings = [{ code: 'UNKNOWN_MODEL', count: 1 }, { code: 'MISSING_TIMESTAMP', count: 1 }]
  assert.ok(validateReport(report).ok)
  report.hourly.push(valid('zero').hourly[0]!)
  expectMismatch(report, 'FALSE_PRECISION')
  report.hourly = []
  report.unattributed = none.unattributed
  report.summary.tokens = agent.tokens = none.summary.tokens
  report.coverage.tokenCoverage = coverage.tokenCoverage = none.coverage.tokenCoverage
  report.warnings = [{ code: 'PARTIAL_TOKEN_COVERAGE', count: 1 }]
  assert.ok(validateReport(report).ok)
})

test('unknown records permit a verified partial total and never a subset presented as a complete split', () => {
  const report = valid('multi-agent')
  const source = report.coverage.agents[0]!
  report.coverage.omittedRecords = source.omittedRecords = 2
  report.coverage.tokenCoverage.totalTokens = source.tokenCoverage.totalTokens = 'partial'
  report.warnings.push({ code: 'CROSS_YEAR_SESSION', count: 2 })
  assert.ok(validateReport(report).ok)
  report.summary.tokens.inputTokens = 245
  expectMismatch(report, 'FIELD_COVERAGE')
  expectMismatch(report, 'TOKEN_MISMATCH')
})

test('a session with no usage does not need fake calendar buckets beside a verified zero', () => {
  const report = valid('zero')
  const absent = valid('empty')
  const tokens = absent.summary.tokens
  report.selection = {
    mode: 'auto', selectedAgentIds: [], discoveredAgentIds: ['codex', 'grok-cli'], includedAgentIds: ['codex', 'grok-cli'],
  }
  report.agents.push({ agentId: 'grok-cli', tokens, status: 'partial', sessions: 1, modelRequests: null })
  report.coverage.agents.push({
    ...absent.coverage.agents[0]!, status: 'partial', timePrecision: 'session',
    sources: [{ type: 'grok_acp', firstRecordAt: null, lastRecordAt: null }],
  })
  report.coverage.status = 'partial'
  report.coverage.timePrecision = 'mixed'
  for (const key of metricKeys) report.coverage.tokenCoverage[key] = 'partial'
  report.warnings = [{ code: 'PARTIAL_TOKEN_COVERAGE', count: 1 }]
  report.summary = { ...report.summary, agentCount: 2, sessions: 2, modelRequests: null, tokens: { ...tokens, totalTokens: 0 } }
  assert.ok(validateReport(report).ok)
  assert.equal(report.daily[0]!.tokens.inputTokens, 0)
  assert.equal(report.summary.tokens.inputTokens, null)
  assert.equal(report.unattributed.date, null)
  report.summary.tokens.inputTokens = 0
  expectMismatch(report, 'TOKEN_MISMATCH')
})

test('well-formed documents must reconcile agents, models, date and hour independently', () => {
  const changes: ((report: WrappedReportV1) => void)[] = [
    r => r.summary.tokens.totalTokens = 369,
    r => r.agents[0]!.tokens.totalTokens = 201,
    r => r.unattributed.models[0]!.tokens.totalTokens = 81,
    r => r.unattributed.date!.tokens.totalTokens = 79,
    r => r.unattributed.hour!.tokens.totalTokens = 129,
    r => r.models[0]!.tokens.totalTokens = 100,
    r => r.hourly[0]!.tokens.reasoningTokens = 21,
    r => r.daily[0]!.tokens.cacheCreationTokens = 101,
  ]
  for (const change of changes) {
    const report = valid('multi-agent')
    change(report)
    assert.equal(matchesSchema(report), true)
    assert.equal(validateReport(report).ok, false)
  }
})

test('balanced totals cannot hide empty models, false coverage or a misplaced hour in mixed sources', () => {
  const emptyModel = valid('multi-agent')
  emptyModel.models.push({ agentId: 'codex', modelId: 'o3', tokens: aggregateTokens([]), modelRequests: null })
  emptyModel.summary.modelCount++
  expectMismatch(emptyModel, 'MISSING_OBSERVATION')
  const hiddenInput = valid('multi-agent')
  hiddenInput.coverage.agents[0]!.tokenCoverage.inputTokens = 'none'
  expectMismatch(hiddenInput, 'FIELD_COVERAGE')
  const omitted = valid('multi-agent')
  omitted.coverage.omittedRecords = omitted.coverage.agents[0]!.omittedRecords = 18
  expectMismatch(omitted, 'FIELD_COVERAGE')
  const misplaced = valid('multi-agent')
  misplaced.hourly[1]!.hour = 12
  expectMismatch(misplaced, 'EVENT_BOUNDS')
  const sqlite = valid('zero')
  sqlite.coverage.agents[0]!.sources[0]!.type = 'codex_threads'
  expectMismatch(sqlite, 'INVALID_FALLBACK')
})

test('inconsistent counts, duplicate keys, missing warnings and false activity fail semantic validation', () => {
  const cases: [string, (r: WrappedReportV1) => void][] = [
    ['DUPLICATE', r => r.models.push(r.models[0]!)],
    ['DUPLICATE', r => r.daily.push(r.daily[0]!)],
    ['DUPLICATE', r => r.hourly.push(r.hourly[0]!)],
    ['DUPLICATE', r => r.warnings.push(r.warnings[0]!)],
    ['DUPLICATE', r => r.coverage.agents.push(r.coverage.agents[0]!)],
    ['INCLUSION_MISMATCH', r => r.agents.push(r.agents[0]!)],
    ['DISCOVERY_MISMATCH', r => r.selection.discoveredAgentIds.pop()],
    ['INCLUSION_MISMATCH', r => r.selection.includedAgentIds.pop()],
    ['INVALID_SOURCE', r => r.coverage.agents[0]!.sources[0]!.type = 'claude_messages'],
    ['MISSING_WARNING', r => r.warnings = []],
    ['MODEL_COUNT', r => r.summary.modelCount = 3],
    ['AGENT_COUNT', r => r.summary.agentCount = 1],
    ['SESSION_COUNT', r => r.summary.sessions = 3],
    ['REQUEST_MISMATCH', r => r.summary.modelRequests = 3],
    ['REQUEST_MISMATCH', r => r.models[1]!.modelRequests = 2],
    ['ACTIVITY_COUNT', r => r.hourly[0]!.activityEvents = 2],
    ['ACTIVITY_MISMATCH', r => r.activity.longestStreak = 1],
    ['ACTIVITY_MISMATCH', r => r.activity.mostActiveHour = 13],
    ['ACTIVITY_MISMATCH', r => r.activity.peakDate = null],
    ['UNATTRIBUTED_SUBSET', r => r.unattributed.hour!.tokens.totalTokens = 70],
    ['OMISSIONS_MISMATCH', r => r.coverage.omittedRecords = null],
    ['INVALID_COUNT', r => r.agents[0]!.tokens.totalTokens = Number.MAX_SAFE_INTEGER],
  ]
  for (const [code, change] of cases) {
    const report = valid('multi-agent')
    change(report)
    expectMismatch(report, code)
  }
})

test('time zones, annual boundaries, coverage extremes and cutoff are checked as instants', () => {
  const cases: [string, (r: WrappedReportV1) => void][] = [
    ['INVALID_PERIOD', r => r.metadata.timeZone = 'Asia/Unlisted'],
    ['INVALID_PERIOD', r => r.metadata.startAt = '2026-01-01T00:00:00.000Z'],
    ['INVALID_PERIOD', r => r.metadata.endAt = '2026-12-31T16:00:00.000Z'],
    ['INVALID_PERIOD', r => r.metadata.generatedAt = r.metadata.startAt],
    ['DAY_OUTSIDE_PERIOD', r => r.daily[0]!.date = '2026-12-23'],
    ['DAY_OUTSIDE_PERIOD', r => r.daily[0]!.date = '2025-12-31'],
    ['EVENT_BOUNDS', r => r.hourly[0]!.hour = 0],
    ['BOUNDS_MISMATCH', r => r.coverage.lastRecordAt = null],
    ['SOURCE_TIME', r => r.coverage.agents[0]!.sources[0]!.lastRecordAt = r.metadata.endAt],
  ]
  for (const [code, change] of cases) {
    const report = valid('zero')
    change(report)
    expectMismatch(report, code)
  }
})

test('both schema engines reject bad numeric types, unsafe integers, invalid times and unbounded arrays', () => {
  const validReport = valid('zero')
  for (const value of [-1, 1.1, '1', false, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity, -Infinity, {}]) {
    for (const key of metricKeys) {
      const report = structuredClone(validReport)
      Object.assign(report.summary.tokens, { [key]: value })
      expectSchemaError(report)
    }
  }
  const missing = structuredClone(validReport)
  Reflect.deleteProperty(missing.agents[0]!.tokens, 'reasoningTokens')
  expectSchemaError(missing)
  for (const date of ['2026-02-29', '2026-04-31', '2026-1-1', '2026-02-01T00:00:00Z']) {
    expectSchemaError({ ...validReport, daily: [{ ...validReport.daily[0], date }] })
  }
  for (const startAt of ['2026-01-01T00:00:00.000', '2025-02-29T00:00:00.000Z', '2026-01-01T25:00:00.000Z']) {
    expectSchemaError({ ...validReport, metadata: { ...validReport.metadata, startAt } })
  }
  expectSchemaError({ ...validReport, hourly: [{ ...validReport.hourly[0], hour: 24 }] })
  expectSchemaError({ ...validReport, daily: Array(367).fill(validReport.daily[0]) })
  expectSchemaError({ ...validReport, hourly: Array(25).fill(validReport.hourly[0]) })
  expectSchemaError({ ...validReport, schemaVersion: '1.0.1' })
})

test('both validators reject private fields at every depth without echoing the offending string', () => {
  const report = valid('multi-agent')
  const targets = [
    report, report.metadata, report.selection, report.coverage, report.coverage.agents[0]!,
    report.coverage.agents[0]!.sources[0]!, report.coverage.tokenCoverage, report.summary, report.summary.tokens,
    report.agents[0]!, report.models[0]!, report.daily[0]!, report.hourly[0]!, report.activity,
    report.unattributed, report.unattributed.models[0]!, report.unattributed.hour!, report.warnings[0]!,
  ]
  for (const [i, key] of [
    'apiKey', 'deviceName', 'account', 'repoUrl', 'project', 'path', 'prompt', 'sessionId', 'userName', 'requestId',
    'responseId', 'errorLog', 'sourceCode', 'token', 'deviceFingerprint', 'conversation', 'message', 'PRIVATE',
  ].entries()) {
    const target = targets[i]!
    Object.defineProperty(target, key, { value: 'PRIVATE', configurable: true, enumerable: true })
    expectSchemaError(report)
    Reflect.deleteProperty(target, key)
  }
  Object.defineProperty(report.metadata, '__proto__', { value: 'PRIVATE', enumerable: true })
  expectSchemaError(report)
})

test('allowlisted keys cannot carry arbitrary model names, paths, credentials or warnings', () => {
  const report = valid('multi-agent')
  for (const value of ['PRIVATE', 'gpt-5-PRIVATE', 'sk-PRIVATE', '/Users/PRIVATE', 'https://PRIVATE', 'PRIVATE'.repeat(100)]) {
    expectSchemaError({ ...report, models: [{ ...report.models[0], modelId: value }] })
    expectSchemaError({ ...report, agents: [{ ...report.agents[0], agentId: value }] })
    expectSchemaError({ ...report, metadata: { ...report.metadata, collectorVersion: value } })
    expectSchemaError({ ...report, metadata: { ...report.metadata, timeZone: value } })
    expectSchemaError({ ...report, warnings: [{ code: value, count: 1 }] })
  }
  expectSchemaError({ ...report, warnings: [{ code: 'PARSE_ERROR', count: 0 }] })
  expectSchemaError({ ...report, models: [{ ...report.models[0], modelId: 'unknown' }] })
})
