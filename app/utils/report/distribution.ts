import { attributionSeconds, channelCode, type Channel } from '../../../shared/wrapped/distribution.ts'
import { isShareId, officialShareId } from '../../../shared/wrapped/sharing.ts'
import { campaignFields } from '../analytics/pages.ts'

const domains: Partial<Record<Channel, string[]>> = {
  x: ['twitter.com', 'x.com', 't.co'], youtube: ['youtube.com', 'youtu.be'], github: ['github.com'],
  reddit: ['reddit.com', 'redd.it'], discord: ['discord.com', 'discord.gg'], linkedin: ['linkedin.com', 'lnkd.in'],
  producthunt: ['producthunt.com'], search: ['google.com', 'bing.com', 'duckduckgo.com', 'baidu.com', 'search.yahoo.com', 'google.co.uk', 'google.co.jp'],
}

export function visitChannel(url: URL, referrer: string): Channel {
  const source = campaignFields(url.searchParams).campaign_source
  if (source) {
    if (source === 'twitter') return 'x'
    if (source === 'google') return 'search'
    return channelCode(source)
  }
  try {
    const from = new URL(referrer)
    if (from.origin === url.origin || !['http:', 'https:'].includes(from.protocol)) return 'direct_or_unknown'
    for (const [channel, hosts] of Object.entries(domains)) {
      if (hosts.some(host => from.hostname === host || from.hostname.endsWith('.' + host))) return channelCode(channel)
    }
    return 'other'
  }
  catch { return 'direct_or_unknown' }
}

const key = 'wrapped:referral'
const valid = (target: unknown) => isShareId(target) || target === officialShareId

// Only a confirmed view can start a window. Refreshes cannot extend it.
// The server independently checks the visitor, the timestamp and visibility.
export function referralHeaders(now = Date.now()): Record<string, string> {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (value && valid(value.target) && Number.isSafeInteger(value.at)
      && now >= value.at && now - value.at < attributionSeconds * 1000) {
      return { 'X-Wrapped-Referral': value.target }
    }
    if (value) sessionStorage.removeItem(key)
  }
  catch { /* No attribution if storage is unavailable. */ }
  return {}
}

export function rememberVisit(target: string, now = Date.now()) {
  try {
    if (valid(target) && !referralHeaders(now)['X-Wrapped-Referral']) {
      sessionStorage.setItem(key, JSON.stringify({ target, at: now }))
    }
  }
  catch { /* Reading never depends on storage. */ }
}
