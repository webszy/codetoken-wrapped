import { letterNames } from '../../constants/letter-prompt.ts'
import { officialShareId, shareLink } from '../../../shared/wrapped/sharing.ts'
import { annualLevelLabel, resolveAnnualLevel } from './annual-level.ts'
import { formatReportNumber, fullReportNumber } from './format-number.ts'
import type { LetterData } from './letter-data.ts'

// Bump when changing the drawing, fonts or renderer. Neither the internal
// version counter nor a digest of the full report belongs in a public URL.
const template = 'certificate-3:1200x630:en'
type Metrics = Pick<LetterData, 'year' | 'companions' | 'totalTokens' | 'activeDays' | 'longestStreak' | 'sessions'>
const valid = (n: number | null) => n !== null && Number.isSafeInteger(n) && n >= 0
const count = (n: number | null) => valid(n) ? fullReportNumber(n) : undefined

// Only the named snapshot currently has a public profile. Never fall back to
// the signed-in viewer or to the report owner's private Clerk profile.
export function previewFields(report: Metrics, publicName?: string) {
  const name = publicName?.normalize('NFC').trim().replace(/^@+/, '').trim()
  const display = name && /^[\p{L}\p{N}\p{M} ._·-]+$/u.test(name) ? name : undefined
  const level = resolveAnnualLevel(report.totalTokens)
  return {
    year: report.year,
    agent: letterNames[report.companions[0]!],
    name: display && [...display].length > 48 ? [...display].slice(0, 47).join('') + '…' : display,
    levelId: level?.level,
    tokens: valid(report.totalTokens) ? formatReportNumber(report.totalTokens) : undefined,
    days: count(report.activeDays),
    streak: count(report.longestStreak),
    sessions: count(report.sessions),
    level: level ? annualLevelLabel(level) : undefined,
  }
}

export type PreviewFields = ReturnType<typeof previewFields>

export async function reportPreview(id: string, report: Metrics, nickname?: string) {
  const fields = previewFields(report, id === officialShareId ? nickname : undefined)
  const { name, year, agent, tokens, days, sessions, level } = fields
  const heading = (name ?? 'A Coder') + "'s " + year + ' ' + agent + ' Wrapped'
  const stats = [
    tokens && tokens + ' observed tokens',
    days && days + (days === '1' ? ' active day' : ' active days'),
    sessions && sessions + (sessions === '1' ? ' session' : ' sessions'),
  ].filter(Boolean).join(', ')
  const description = [stats, level, 'Discover ' + heading].filter(Boolean).join('. ') + '.'
  const bytes = new TextEncoder().encode(JSON.stringify([template, id, fields, valid(report.totalTokens) ? report.totalTokens : null]))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const revision = Array.from(digest.slice(0, 12), n => n.toString(16).padStart(2, '0')).join('')
  const url = shareLink(id).shareUrl
  const image = new URL('/api/reports/public/' + id + '/og.png?v=' + revision, url).href
  return { fields, title: heading + ' | CodeToken', description, url, image, revision }
}
