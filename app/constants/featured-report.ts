import { creatorXUsername } from './creator-projects.ts'
import { reportYear } from './prompt.ts'

export const featuredReportUrl = `/report/${creatorXUsername}`

export function resolveReportYear(param: unknown) {
  if (param === creatorXUsername) return reportYear
  return typeof param === 'string' && /^20\d{2}$/.test(param) ? Number(param) : undefined
}
