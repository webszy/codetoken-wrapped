import { instant, localDate, timeZoneId } from './schema.ts'
import type { WarningCode, WrappedReportV1 } from './schema.ts'

type Metadata = WrappedReportV1['metadata']
type Window = Pick<Metadata, 'startAt' | 'endAt' | 'timeZone'>

export type UsageTime =
  | { precision: 'event', at: string }
  | { precision: 'day', date: string }
  | { precision: 'session', startedAt: string | null, endedAt: string | null }
  | { precision: 'unknown' }

export type Attribution =
  | { included: true, date: string | null, hour: number | null }
  | { included: false, warning: WarningCode | null }

// One collection uses one zone for every event. Reuse its immutable ICU
// formatter, keeping memory bounded even when validating many other zones.
let lastCalendar: { timeZone: string, format: Intl.DateTimeFormat } | undefined
function calendar(timeZone: string) {
  if (lastCalendar && lastCalendar.timeZone === timeZone) return lastCalendar.format
  if (!timeZoneId.safeParse(timeZone).success) throw new RangeError('INVALID_TIME_ZONE')
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  })
  lastCalendar = { timeZone, format }
  return format
}

function localTime(format: Intl.DateTimeFormat, ms: number) {
  const parts = Object.fromEntries(format.formatToParts(ms).map(part => [part.type, part.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) }
}

// Find the first instant of the local year, including zones with fractional offsets.
function yearStart(year: number, format: Intl.DateTimeFormat) {
  let lo = Date.UTC(year, 0, 1) - 86_400_000
  let hi = lo + 2 * 86_400_000
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (localTime(format, mid).date < `${year}-01-01`) lo = mid + 1
    else hi = mid
  }
  return new Date(lo).toISOString()
}

export function reportWindow({ year, timeZone, collectedAt }: Pick<Metadata, 'year' | 'timeZone' | 'collectedAt'>): Window {
  if (!Number.isInteger(year) || year < 2000 || year > 2099 || !instant.safeParse(collectedAt).success) {
    throw new RangeError('INVALID_PERIOD')
  }
  const format = calendar(timeZone)
  const startAt = yearStart(year, format)
  const nextYear = yearStart(year + 1, format)
  if (collectedAt <= startAt) throw new RangeError('EMPTY_PERIOD')
  return { startAt, endAt: collectedAt < nextYear ? collectedAt : nextYear, timeZone }
}

export function lastLocalDate(window: Window) {
  return localTime(calendar(window.timeZone), Date.parse(window.endAt) - 1).date
}

/** Only an event has an hour. A session's last observed instant is inclusive. */
export function attributeTime(time: UsageTime, window: Window): Attribution {
  const { startAt, endAt, timeZone } = window
  const outside = { included: false, warning: null } as const
  if (time.precision === 'event') {
    if (!instant.safeParse(time.at).success) throw new RangeError('INVALID_TIME')
    if (time.at < startAt || time.at >= endAt) return outside
    return { included: true, ...localTime(calendar(timeZone), Date.parse(time.at)) }
  }
  if (time.precision === 'day') {
    if (!localDate.safeParse(time.date).success) throw new RangeError('INVALID_DATE')
    const first = localTime(calendar(timeZone), Date.parse(startAt)).date
    if (time.date < first || time.date > lastLocalDate(window)) return outside
    return { included: true, date: time.date, hour: null }
  }
  if (time.precision === 'unknown') return { included: false, warning: 'MISSING_TIMESTAMP' }
  const { startedAt, endedAt } = time
  if (startedAt === null || endedAt === null) return { included: false, warning: 'INCOMPLETE_SESSION' }
  if (!instant.safeParse(startedAt).success || !instant.safeParse(endedAt).success || startedAt > endedAt) {
    throw new RangeError('INVALID_SESSION')
  }
  if (endedAt < startAt || startedAt >= endAt) return outside
  if (startedAt < startAt || endedAt >= endAt) {
    const format = calendar(timeZone)
    const firstYear = localTime(format, Date.parse(startedAt)).date.slice(0, 4)
    const lastYear = localTime(format, Date.parse(endedAt)).date.slice(0, 4)
    return { included: false, warning: firstYear === lastYear ? 'INCOMPLETE_SESSION' : 'CROSS_YEAR_SESSION' }
  }
  return { included: true, date: null, hour: null }
}
