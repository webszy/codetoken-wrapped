import { metricKeys, tokenMetricsSchema } from './schema.ts'
import type { TokenMetrics, WrappedReportV1 } from './schema.ts'

type Count = number | null

/** Null means no observation. Only the verified total may describe a known subset. */
export function sumCounts(values: Count[], allowSubset = false): Count {
  let sum = 0
  let observed = 0
  for (const value of values) {
    if (value === null) continue
    if (!Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(sum + value)) {
      throw new RangeError('INVALID_COUNT')
    }
    observed++
    sum += value
  }
  return observed && (allowSubset || observed === values.length) ? sum : null
}

export function validTokenMetrics(tokens: TokenMetrics): boolean {
  if (!tokenMetricsSchema.safeParse(tokens).success) return false
  const { totalTokens, inputTokens, outputTokens, cachedReadTokens, cacheCreationTokens, reasoningTokens } = tokens
  const cached = (cachedReadTokens ?? 0) + (cacheCreationTokens ?? 0)
  const reasoning = reasoningTokens ?? 0
  if (inputTokens !== null && cached > inputTokens) return false
  if (outputTokens !== null && reasoning > outputTokens) return false
  if (inputTokens !== null && outputTokens !== null) return totalTokens === inputTokens + outputTokens
  // Even without the full split, disjoint known parts are a lower bound.
  const minimum = (inputTokens ?? cached) + (outputTokens ?? reasoning)
  return Number.isSafeInteger(minimum) && (totalTokens === null || minimum <= totalTokens)
}

type Inclusion = 'included' | 'separate' | 'unknown'
export interface TokenParts {
  reportedTotal: Count
  reportedInput: Count
  reportedOutput: Count
  cachedRead: Count
  cacheCreation: Count
  reasoning: Count
}

export interface TokenSemantics {
  cachedRead: Inclusion
  cacheCreation: Inclusion
  reasoning: Inclusion
}

function extra(amount: Count, inclusion: Inclusion): Count {
  if (inclusion === 'included') return 0 // Zero additional tokens, not an observed zero.
  return inclusion === 'separate' ? amount : null
}

/** Arithmetic only. An adapter must establish the field semantics for its exact version. */
export function normalizeTokenMetrics(parts: TokenParts, semantics: TokenSemantics): TokenMetrics {
  for (const value of Object.values(parts)) {
    if (value !== null && (!Number.isSafeInteger(value) || value < 0)) throw new RangeError('INVALID_COUNT')
  }
  const inputTokens = sumCounts([
    parts.reportedInput,
    extra(parts.cachedRead, semantics.cachedRead),
    extra(parts.cacheCreation, semantics.cacheCreation),
  ])
  const outputTokens = sumCounts([parts.reportedOutput, extra(parts.reasoning, semantics.reasoning)])
  const tokens = {
    totalTokens: parts.reportedTotal ?? sumCounts([inputTokens, outputTokens]),
    inputTokens,
    outputTokens,
    cachedReadTokens: parts.cachedRead,
    cacheCreationTokens: parts.cacheCreation,
    reasoningTokens: parts.reasoning,
  }
  if (!validTokenMetrics(tokens)) throw new RangeError('UNVERIFIED_USAGE')
  return tokens
}

export function aggregateTokens(rows: TokenMetrics[]): TokenMetrics {
  const totals = {} as TokenMetrics
  const mixedTotals = rows.some(row => row.totalTokens === null) && rows.some(row => row.totalTokens !== null)
  for (const key of metricKeys) {
    const sum = sumCounts(rows.map(row => row[key]), key === 'totalTokens')
    // A split spanning unverified rows would describe a different population
    // from the reported total, even if that split happened to be available.
    totals[key] = mixedTotals && key !== 'totalTokens' ? null : sum
  }
  return totals
}

export function deriveActivity(
  daily: WrappedReportV1['daily'],
  hourly: WrappedReportV1['hourly'],
): WrappedReportV1['activity'] {
  const days = [...daily].sort((a, b) => a.date.localeCompare(b.date))
  let streak = 0
  let longestStreak = 0
  let previous: number | undefined
  let peakDayTokens: Count = null
  let peakDate: string | null = null
  for (const { date, tokens } of days) {
    // These are calendar labels, not UTC instants of local midnight (DST).
    const day = Date.parse(date) / 86_400_000
    streak = previous !== undefined && day === previous + 1 ? streak + 1 : 1
    longestStreak = Math.max(longestStreak, streak)
    previous = day
    if (tokens.totalTokens !== null && (peakDayTokens === null || tokens.totalTokens > peakDayTokens)) {
      peakDayTokens = tokens.totalTokens
      peakDate = date
    }
  }
  const busiest = [...hourly].sort((a, b) => b.activityEvents - a.activityEvents || a.hour - b.hour)[0]
  return { activeDays: days.length, longestStreak, peakDayTokens, peakDate, mostActiveHour: busiest?.hour ?? null }
}
