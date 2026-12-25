export const channels = ['x', 'youtube', 'github', 'reddit', 'discord', 'linkedin', 'producthunt', 'search', 'direct_or_unknown', 'other'] as const
export type Channel = typeof channels[number]
export const attributionSeconds = 1800

export function channelCode(input: unknown): Channel {
  return channels.find(code => input === code) ?? 'direct_or_unknown'
}

export const ranges = ['today', '7d', '30d', 'all'] as const
export type StatsRange = typeof ranges[number]
export const agentNames = { codex: 'Codex', claude: 'Claude Code', grok: 'Grok Build', antigravity: 'Antigravity', legacy: 'Legacy All' }
export type StatsAgent = keyof typeof agentNames

type Counts<K extends string> = Record<K, number>
type Flow = Counts<'views' | 'added' | 'removed'>
type Business = Counts<'known' | 'reports' | 'created' | 'uploaded' | 'ready' | 'failed'>
interface Distribution extends Flow {
  likes: number
  gainedViews: number
  tasks: number
  reports: number
  channels: { channel: Channel, views: number }[]
}

export interface OperatorStats {
  timezone: 'UTC'
  range: StatsRange
  dataUpdatedAt: string
  coverageStart: string
  coverageAt: string
  businessStart: string | null
  current: Counts<'known' | 'users' | 'reports' | 'published' | 'private' | 'versions' | 'waiting' | 'queued' | 'processing' | 'pending' | 'closed'>
    & Record<'shareRate' | 'perUser' | 'averageViews' | 'reach', number | null>
  period: Business & Counts<'active' | 'deleted' | 'regenerated'> & { successRate: number | null }
  agents: (Counts<'users' | 'reports' | 'published' | 'versions' | 'generated'> & { agent: StatsAgent, share: number | null })[]
  daily: {
    date: string
    business: (Business & { agents: Record<string, number> }) | null
    deleted: number | null
    distribution: Flow | null
    demo: Flow | null
  }[]
  normal: Distribution
  official: Distribution
  sources: {
    label: string
    agent: StatsAgent
    enabled: number | null
    views: number
    likes: number
    tasks: number
    successes: number
    daily: (number | null)[]
  }[]
  next: number | null
}
