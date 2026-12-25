import { sumCounts } from '../../../shared/wrapped/accounting.ts'
import { validateReport } from '../../../shared/wrapped/consistency.ts'
import { lastLocalDate } from '../../../shared/wrapped/time.ts'
import { agentNames } from '../../../shared/wrapped/schema.ts'
import type { AgentId, ModelId, TokenMetrics, WrappedReportV1 } from '../../../shared/wrapped/schema.ts'

export type Companion = 'codex' | 'claude' | 'antigravity' | 'grok'

const companionIds: Partial<Record<AgentId, Companion>> = {
  'codex': 'codex',
  'claude-code': 'claude',
  'antigravity-cli': 'antigravity',
  'antigravity-ide': 'antigravity',
  'grok-cli': 'grok',
}

export interface LetterPoint {
  label: string
  value: number | null
  /** Fraction of known tokens attributed to this dimension. */
  share: number | null
  activityEvents?: number
  sampleDays?: number
  subtotal?: number | null
  monthState?: 'future' | 'ongoing' | 'missing' | 'unknown' | 'partial' | 'observed'
}

export interface LetterSeries {
  points: LetterPoint[]
  peaks: LetterPoint[]
  partial: boolean
  total: number | null
}

export interface LetterData {
  personal: boolean
  through: string
  observedRange?: readonly [string, string]
  modelRequests: number | null
  agentCount: number
  modelCount: number
  year: number
  timeZone: string
  totalTokens: number | null
  /** Cache reads and writes are included in input. Reasoning is included in output. */
  tokens: TokenMetrics
  /** Overlapping dimensions. Absent = no such bucket, null = amount unknown. */
  unattributed: { model?: number | null, date?: number | null, hour?: number | null }
  companions: Companion[]
  habit: string
  activeDays: number
  longestStreak: number
  sessions: number | null
  partial: boolean
  identity: { level: number, title: string, badges: string[] } | null
  agents: LetterSeries
  models: LetterSeries
  hours: LetterSeries
  weekdays: LetterSeries
  months: LetterSeries
}

const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const modelNames: Partial<Record<ModelId, string>> = {
  'gpt-5.4': 'GPT-5.4',
  'gpt-5.2': 'GPT-5.2',
  'claude-opus-4-6': 'Opus 4.6',
  'gemini-2.5-pro': 'Gemini 2.5 Pro',
  'grok-4': 'Grok 4',
}

// Only a known subtotal is additive in V1. An unobserved axis position stays null.
function series(entries: [string, number | null][], partial: boolean, axis?: string[]): LetterSeries {
  const observed = new Map<string, number | null>()
  for (const [label, value] of entries) {
    observed.set(label, sumCounts([observed.get(label) ?? null, value], true))
  }
  const total = sumCounts([...observed.values()], true)
  const points = (axis ?? [...observed.keys()]).map((label) => {
    const value = observed.get(label) ?? null
    return { label, value, share: value !== null && total ? value / total : null }
  })
  if (!axis) points.sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
  const peak = Math.max(0, ...points.map(point => point.value ?? 0))
  return {
    total,
    points,
    peaks: peak > 0 ? points.filter(point => point.value === peak) : [],
    partial: partial || entries.some(([, value]) => value === null),
  }
}

// Preview rules only. Neither badges nor rank are fields in the V1 contract.
const demoRanks = [
  { minimum: 1, title: 'The Observer' },
  { minimum: 100_000, title: 'The Dreamer' },
  { minimum: 500_000, title: 'The Seeker' },
  { minimum: 1_000_000, title: 'The Explorer' },
  { minimum: 5_000_000, title: 'The Voyager' },
  { minimum: 10_000_000, title: 'The Navigator' },
  { minimum: 50_000_000, title: 'The Cartographer' },
  { minimum: 100_000_000, title: 'The Astronomer' },
]

function nightShare(hourly: LetterSeries) {
  // 21:00–02:59 in the report's own time zone, using only assigned tokens.
  const night = sumCounts(hourly.points.filter((_, h) => h >= 21 || h < 3).map(p => p.value), true)
  return night !== null && hourly.total ? night / hourly.total : null
}

function describeHabit(hourly: LetterSeries, night: number | null) {
  if (hourly.total === null) return 'No hourly token counts are available.'
  if (hourly.total === 0) return 'The recorded hours show zero tokens.'
  if (night !== null && night >= 0.3) {
    const share = night > .999 && night < 1
      ? '>99.9%'
      : new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 }).format(night)
    return hourly.partial
      ? `${share} of tokens with a known hour fell between 9 pm and 3 am.`
      : `${share} of your tokens fell between 9 pm and 3 am.`
  }
  if (hourly.peaks.length === 1) return `Recorded token use peaked at ${hourly.peaks[0]!.label}:00.`
  return `${hourly.peaks.length} hours tied for the highest recorded token use.`
}

function demoIdentity(report: WrappedReportV1, night: number | null) {
  const { summary, activity } = report
  const tokens = summary.tokens.totalTokens
  if (tokens === null || tokens === 0) return null
  const rank = demoRanks.findLastIndex(rule => tokens >= rule.minimum)
  const badges = []
  if (night !== null && night >= 0.3) badges.push('Night Owl')
  if (summary.modelCount >= 4) badges.push('Pathfinder')
  if (activity.longestStreak >= 30) badges.push('Steadfast')
  return { level: rank + 1, title: demoRanks[rank]!.title, badges }
}

function checkedReport(input: unknown) {
  const result = validateReport(input)
  if (!result.ok) throw new TypeError('INVALID_WRAPPED_REPORT')
  return result.report
}

// Development specimen only. Personal editions never call the preview grading rules.
export function toLetterData(input: unknown): LetterData {
  const report = checkedReport(input)
  const data = mapReport(report, false)
  if (!data.partial) data.identity = demoIdentity(report, data.hours.partial ? null : nightShare(data.hours))
  return data
}

export function toPersonalLetterData(input: unknown): LetterData {
  const report = checkedReport(input)
  if (!report.agents.length) throw new TypeError('EMPTY_WRAPPED_REPORT')
  return mapReport(report, true)
}

function mapReport(report: WrappedReportV1, personal: boolean): LetterData {
  const { metadata, coverage, summary, activity, unattributed } = report
  const { year, timeZone } = metadata
  // endAt is exclusive. A full year ends at the first instant of the next local year.
  const cutoff = localCutoff(metadata)
  const incomplete = coverage.status !== 'success' || coverage.tokenCoverage.totalTokens !== 'complete'
    || coverage.omittedRecords !== 0
  const partial = incomplete || cutoff.startsWith(year + '-')
  const hourly = series(report.hourly.map(row => [hours[row.hour]!, row.tokens.totalTokens]),
    partial || !!unattributed.hour, hours)
  const night = nightShare(hourly)
  const companions = new Set<Companion>()
  const agents = series(report.agents.map(({ agentId, tokens }) => {
    const product = companionIds[agentId]
    if (product) companions.add(product)
    return [product === 'antigravity' ? 'Antigravity' : agentNames[agentId], tokens.totalTokens]
  }), partial)
  // Date-only V1 labels already use the selected zone. Read their calendar fields in UTC
  // so a viewer in a different zone cannot move them to a different weekday or month.
  const daily = report.daily.map(row => ({ date: new Date(row.date), value: row.tokens.totalTokens }))
  const partialDays = partial || !!unattributed.date
  const monthly = series(daily.map(row => [months[row.date.getUTCMonth()]!, row.value]), partialDays, months)
  if (personal) {
    for (const row of report.hourly) hourly.points[row.hour]!.activityEvents = row.activityEvents
    markMonths(monthly, report, cutoff, incomplete || !!unattributed.date)
  }
  return {
    personal,
    through: lastLocalDate(metadata),
    agentCount: summary.agentCount,
    modelCount: summary.modelCount,
    modelRequests: summary.modelRequests,
    year,
    timeZone,
    partial,
    totalTokens: summary.tokens.totalTokens,
    tokens: summary.tokens,
    unattributed: {
      ...(unattributed.models.length && { model: sumCounts(unattributed.models.map(row => row.tokens.totalTokens), true) }),
      ...(unattributed.hour && { hour: unattributed.hour.tokens.totalTokens }),
      ...(unattributed.date && { date: unattributed.date.tokens.totalTokens }),
    },
    companions: [...companions],
    habit: describeHabit(hourly, night),
    activeDays: activity.activeDays,
    longestStreak: activity.longestStreak,
    sessions: summary.sessions,
    // No published grading or achievement thresholds yet.
    identity: null,
    agents,
    models: series(report.models.map(row => [modelNames[row.modelId] ?? row.modelId, row.tokens.totalTokens]),
      partial || unattributed.models.length > 0),
    hours: hourly,
    weekdays: personal
      ? weekdayAverages(report, monthly.partial, cutoff)
      : series(daily.map(row => [weekdays[(row.date.getUTCDay() + 6) % 7]!, row.value]), partialDays, weekdays),
    months: monthly,
  }
}

// The local date containing the exclusive cutoff is never a completed sample.
// Use calendar labels even on days with 23 or 25 hours.
function localCutoff(metadata: WrappedReportV1['metadata']) {
  const calendar = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: metadata.timeZone,
  })
  const parts = Object.fromEntries(calendar.formatToParts(Date.parse(metadata.endAt)).map(p => [p.type, p.value]))
  return [parts.year, parts.month, parts.day].join('-')
}

function weekdayAverages({ daily }: WrappedReportV1, partial: boolean, cutoff: string): LetterSeries {
  const samples = weekdays.map(() => [] as number[])
  for (const { date, tokens } of daily) {
    if (date >= cutoff || tokens.totalTokens === null) continue
    samples[(new Date(date).getUTCDay() + 6) % 7]!.push(tokens.totalTokens)
  }
  const points = samples.map((values, i) => {
    const subtotal = sumCounts(values)
    const value = subtotal === null ? null : subtotal / values.length
    return { label: weekdays[i]!, value, sampleDays: values.length, subtotal, share: null }
  })
  // Sparse weeks can still show observed means, without claiming a seven-day winner.
  const comparable = points.every(p => p.sampleDays > 0) && (!partial
    || points.every(p => p.sampleDays === points[0]!.sampleDays))
  const max = Math.max(0, ...points.map(p => p.value ?? 0))
  return {
    points, partial: partial || !comparable,
    total: sumCounts(points.map(p => p.subtotal), true),
    peaks: comparable && max > 0 ? points.filter(p => p.value === max) : [],
  }
}

function markMonths(series: LetterSeries, { metadata, daily }: WrappedReportV1, cutoff: string, incomplete: boolean) {
  const last = lastLocalDate(metadata)
  series.points.forEach((point, i) => {
    const prefix = metadata.year + '-' + String(i + 1).padStart(2, '0')
    const rows = daily.filter(row => row.date.startsWith(prefix))
    const count = rows.filter(row => row.tokens.totalTokens !== null).length
    const days = new Date(Date.UTC(metadata.year, i + 1, 0)).getUTCDate()
    point.sampleDays = count
    if (prefix > last.slice(0, 7)) point.monthState = 'future'
    else if (prefix === cutoff.slice(0, 7)) point.monthState = 'ongoing'
    else if (!rows.length) point.monthState = 'missing'
    else if (!count) point.monthState = 'unknown'
    else if (incomplete || count < days) point.monthState = 'partial'
    else point.monthState = 'observed'
    if (point.monthState !== 'observed') series.partial = true
  })
}
