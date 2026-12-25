import { reportYear } from './prompt.ts'

export const featuredReportUrl = `/report/${reportYear}`

export function resolveReportYear(param: unknown) {
  return typeof param === 'string' && /^20\d{2}$/.test(param) ? Number(param) : undefined
}
