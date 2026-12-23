import { sumCounts } from '../../../shared/wrapped/accounting.ts'
import { validateReport } from '../../../shared/wrapped/consistency.ts'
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
}

export interface LetterSeries {
  points: LetterPoint[]
  peaks: LetterPoint[]
  partial: boolean
  total: number | null
}

export interface LetterData {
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
    const share = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 }).format(night)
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

/** Trust boundary for synthetic fixtures and future API payloads. No repair or fallback. */
export function toLetterData(input: unknown): LetterData {
  const result = validateReport(input)
  if (!result.ok) throw new TypeError('INVALID_WRAPPED_REPORT')
  const { report } = result
  const { metadata, coverage, summary, activity, unattributed } = report
  const { year, timeZone } = metadata
  // endAt is exclusive. A full year ends at the first instant of the next local year.
  const endYear = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone }).format(new Date(metadata.endAt))
  const partial = coverage.status !== 'success' || coverage.tokenCoverage.totalTokens !== 'complete'
    || coverage.omittedRecords !== 0 || endYear === String(year)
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
  return {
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
    identity: partial ? null : demoIdentity(report, hourly.partial ? null : night),
    agents,
    models: series(report.models.map(row => [modelNames[row.modelId] ?? row.modelId, row.tokens.totalTokens]),
      partial || unattributed.models.length > 0),
    hours: hourly,
    weekdays: series(daily.map(row => [weekdays[(row.date.getUTCDay() + 6) % 7]!, row.value]), partialDays, weekdays),
    months: series(daily.map(row => [months[row.date.getUTCMonth()]!, row.value]), partialDays, months),
  }
}
