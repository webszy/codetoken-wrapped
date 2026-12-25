import { isShareId, officialShareId } from '../../shared/wrapped/sharing.ts'
import { reportYear } from './prompt.ts'
import type { LetterEdition } from '../utils/report/letter-book'

interface FeaturedReport {
  slug: string
  load: () => Promise<{ officialDemo: LetterEdition }>
}

// Set to null to retire the snapshot and restore the original year-only Demo.
export const featuredReport: FeaturedReport | null = {
  slug: officialShareId,
  load: () => import('../utils/report/official-demo.ts'),
}

export const featuredReportUrl = `/report/${featuredReport?.slug ?? reportYear}`

export function resolveReportYear(param: unknown) {
  if (isShareId(param) || (featuredReport && param === featuredReport.slug)) return reportYear
  return typeof param === 'string' && /^20\d{2}$/.test(param) ? Number(param) : undefined
}

export function isPersonalReport(query: Record<string, unknown>) {
  return Object.hasOwn(query, 'task') || Object.hasOwn(query, 'version')
}

export function isWrappedReportRoute(param: unknown, query: Record<string, unknown>) {
  return param === String(reportYear) || ((isShareId(param) || (!!featuredReport && param === featuredReport.slug)) && !isPersonalReport(query))
}
