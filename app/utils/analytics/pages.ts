import { isShareId, officialShareId } from '../../../shared/wrapped/sharing.ts'
import { reportYear } from '../../constants/prompt.ts'

const paths = {
  home: '/', privacy: '/privacy', terms: '/terms', not_found: '/404',
  official_demo: '/report/' + officialShareId, legacy_demo: '/report/' + reportYear,
  private_report: '/report/private', public_report: '/report/public',
}

function classify(url: URL) {
  const path = url.pathname.replace(/\/$/, '') || '/'
  if (path === '/') return 'home'
  if (path === '/privacy') return 'privacy'
  if (path === '/terms') return 'terms'
  const personal = url.searchParams.has('task') || url.searchParams.has('version')
  if (path === paths.legacy_demo) return personal ? 'private_report' : 'legacy_demo'
  if (!personal && path === paths.official_demo) return 'official_demo'
  if (!personal && path.startsWith('/report/') && isShareId(path.slice(8))) return 'public_report'
  return 'not_found'
}

// Campaign codes are reviewed marketing vocabulary. Slug syntax alone also admits
// UUIDs, usernames and credentials. Never forward arbitrary query strings.
const campaigns = {
  utm_source: ['campaign_source', ['x', 'youtube', 'github', 'reddit', 'producthunt', 'discord', 'twitter', 'google', 'newsletter', 'linkedin']],
  utm_medium: ['campaign_medium', ['social', 'video', 'referral', 'community', 'email', 'organic', 'cpc']],
  utm_campaign: ['campaign_name', ['wrapped_2026_launch', 'wrapped_2026']],
  utm_content: ['campaign_content', ['demo', 'official_demo', 'homepage', 'hero', 'cta', 'post', 'video', 'bio', 'banner', 'description', 'pinned_comment']],
  utm_term: ['campaign_term', ['codex', 'claude', 'antigravity', 'grok', 'ai_coding', 'wrapped', 'codetoken']],
} as const

export function campaignFields(query: URLSearchParams) {
  const fields: Record<string, string> = {}
  for (const [key, [field, allowed]] of Object.entries(campaigns)) {
    const values = query.getAll(key)
    const value = values[0]
    if (values.length === 1 && value && /^[a-z0-9_-]{1,48}$/.test(value) && allowed.some(code => code === value)) fields[field] = value
  }
  return fields
}

export function referrer(value: string, origin: string) {
  try {
    const url = new URL(value)
    if (url.origin === origin) return origin + paths[classify(url)]
    if (!/^https?:$/.test(url.protocol)) return ''
    // Discard paths, queries, credentials and private subdomains.
    const host = url.hostname.replace(/^(www|m|l)\./, '')
    if (['google.com', 'bing.com', 'duckduckgo.com', 'x.com', 'twitter.com', 't.co', 'youtube.com', 'youtu.be',
      'github.com', 'reddit.com', 'producthunt.com', 'discord.com', 'discord.gg', 'linkedin.com', 'facebook.com'].includes(host)) {
      return url.protocol + '//' + host + '/'
    }
  }
  catch { /* No valid referrer. */ }
  return ''
}

export function pageFields(url: URL, previous: string, missing = false) {
  const type = missing ? 'not_found' : classify(url)
  const path = paths[type]
  const report = type === 'private_report' ? 'private' : type === 'public_report' ? 'public'
    : type === 'legacy_demo' || type === 'official_demo' ? 'demo' : undefined
  return {
    page_type: type, page_path: path, page_location: url.origin + path,
    page_title: 'CodeToken Wrapped · ' + type, page_referrer: previous,
    ...(report && { report_type: report, report_year: reportYear }),
    ...campaignFields(url.searchParams),
  }
}

export function eligible(id: string, debug: boolean, local: boolean, ua: string) {
  return /^G-[A-Z0-9]{4,20}$/.test(id) && (!local || debug)
    && !/bot|spider|crawl|slurp|facebookexternalhit|facebookcatalog|meta-external|whatsapp|preview|unfurl|embedly|googleother|google-inspectiontool|lighthouse|curl\/|wget\//i.test(ua)
}
