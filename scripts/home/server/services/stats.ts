import { agentNames, channels, type OperatorStats, type StatsAgent, type StatsRange } from '../../../../shared/wrapped/distribution.ts'
import { officialShareId } from '../../../../shared/wrapped/sharing.ts'
import { currentReport } from '../../letters/scope.ts'

const daySeconds = 86400
const pageSize = 10
const date = (day: number) => new Date(day * daySeconds * 1000).toISOString().slice(0, 10)
const ratio = (n: number, d: number) => d ? n / d : null

// The dashboard reads the same committed pointer as the reader. Only the
// presence of a saved payload matters. No JSON, identities or receipts leave SQL.
const valid = `SELECT r.id,r.clerk_user_id owner,r.share_id target,r.agent,(r.is_public=1 AND r.agent<>'legacy' AND r.legacy_archived=0 AND r.agent=rt.agent) public
  ${currentReport} AND rt.clerk_user_id=r.clerk_user_id AND rt.year=r.year`

const stock = `WITH valid AS (${valid})
  SELECT (SELECT started_at FROM analytics_coverage WHERE id=1) started,
    (SELECT min(created_at) FROM reports WHERE deleting=0) earliest,
    (SELECT count(DISTINCT clerk_user_id) FROM reports WHERE deleting=0) known,
    count(DISTINCT owner) users, count(*) reports, coalesce(sum(public),0) published,
    coalesce(sum(e.views),0) views, coalesce(sum(e.likes),0) likes,
    coalesce(sum(public*e.views),0) publicViews, count(*) FILTER (WHERE public=1 AND e.views>0) visited,
    coalesce((SELECT views FROM report_engagement WHERE target=?),0) demoViews,
    coalesce((SELECT likes FROM report_engagement WHERE target=?),0) demoLikes
  FROM valid LEFT JOIN report_engagement e USING(target)`

// Pin report-scoped lookups. Otherwise SQLite can scan all ready tasks once
// per report. CROSS JOIN below likewise keeps the date/target filter first.
const agentStock = `WITH valid AS (${valid})
  SELECT agent,count(DISTINCT owner) users,count(*) reports,sum(public) published,
    sum((SELECT count(*) FROM report_tasks t INDEXED BY tasks_report_created WHERE t.report_id=valid.id AND t.status='ready')) versions
  FROM valid GROUP BY agent`

const pending = `SELECT
    count(*) FILTER(WHERE t.status='awaiting_upload' AND t.expires_at>?) waiting,
    count(*) FILTER(WHERE t.status='queued') queued,
    count(*) FILTER(WHERE t.status='processing') processing,
    count(*) FILTER(WHERE t.status='expired' OR (t.status='awaiting_upload' AND t.expires_at<=?)) closed
  FROM report_tasks t JOIN reports r ON r.id=t.report_id
  WHERE r.deleting=0 AND t.status IN ('queued','processing','awaiting_upload','expired')`

// A reservation alone does not prove queue admission. Count each unique task
// once, using its first receipt date. Terminal timestamps are maintained by the consumer.
const activity = `WITH events(owner,kind,at,agent) AS (
    SELECT clerk_user_id,'created',created_at,'' FROM report_tasks t
      WHERE created_at>=? AND EXISTS (SELECT 1 FROM reports r WHERE r.id=t.report_id AND r.deleting=0)
    UNION ALL
    SELECT t.clerk_user_id,'uploaded',s.submitted_at,'' FROM report_submissions s
      CROSS JOIN report_tasks t ON t.id=s.task_id AND s.report_id=t.report_id
      JOIN reports r ON r.id=t.report_id AND r.deleting=0
      WHERE s.submitted_at>=? AND t.status IN ('queued','processing','ready','failed')
    UNION ALL
    SELECT t.clerk_user_id,t.status,t.updated_at,r.agent FROM report_tasks t
      JOIN reports r ON r.id=t.report_id AND r.deleting=0
      WHERE t.status IN ('ready','failed') AND t.updated_at>=?
    UNION ALL
    SELECT r.clerk_user_id,'sharing',e.share_changed_at,'' FROM report_engagement e
      JOIN reports r ON r.share_id=e.target WHERE r.deleting=0 AND e.share_changed_at>=?
  )
  SELECT kind,agent,max(at/86400,?) day,count(*) n FROM events WHERE at<? GROUP BY kind,agent,day
  UNION ALL SELECT 'active','',-1,count(DISTINCT owner) FROM events WHERE at<?`

const growth = `WITH firsts AS (
    SELECT 'known' kind,min(created_at) at FROM reports WHERE deleting=0 GROUP BY clerk_user_id
    UNION ALL
    SELECT 'reports',min(t.updated_at) FROM report_tasks t JOIN reports r ON r.id=t.report_id
      WHERE r.deleting=0 AND t.status='ready' GROUP BY t.report_id
  )
  SELECT kind,max(at/86400,?) day,count(*) n FROM firsts WHERE at>=? AND at<? GROUP BY kind,day`

// Expired buckets and live uniqueness keys are disjoint within the same D1 batch.
const traffic = `WITH buckets AS (
    SELECT target,day,channel,views,added,removed FROM distribution_daily WHERE day BETWEEN ? AND ?
    UNION ALL
    SELECT target,day,channel,1,0,0 FROM report_views WHERE channel IS NOT NULL AND day BETWEEN ? AND ?
  )
  SELECT target=? demo,max(day,?) bucket,channel,sum(views) views,sum(added) added,sum(removed) removed
  FROM buckets LEFT JOIN reports r ON r.share_id=target
  WHERE target=? OR r.deleting=0 GROUP BY demo,bucket,channel`

// A task cohort may complete after the end of its creation day. Attribute
// successes from durable task state, including after the browser has closed.
const referrals = `SELECT f.target=? demo,count(*) tasks,
    count(DISTINCT CASE WHEN t.status='ready' THEN t.report_id END) reports
  FROM report_referrals f JOIN report_tasks t ON t.id=f.task_id
  JOIN reports r ON r.id=t.report_id AND r.deleting=0
  WHERE t.created_at>=? AND t.created_at<? GROUP BY demo`

// Only publicly visible sources can appear here. A short display reference
// distinguishes rows without returning a complete share URL or private ID.
const sources = `WITH page AS MATERIALIZED (
    SELECT r.rowid cursor,substr(r.share_id,1,8) label,r.agent,r.created_at/86400 created,r.share_id target
    ${currentReport} AND r.is_public=1 AND r.rowid>? AND r.agent<>'legacy' AND r.legacy_archived=0
      AND r.agent=rt.agent AND rt.clerk_user_id=r.clerk_user_id AND rt.year=r.year ORDER BY r.rowid LIMIT ${pageSize + 1}
  )
  SELECT cursor,label,agent,e.share_changed_at enabled,created,coalesce(e.views,0) views,coalesce(e.likes,0) likes,
    (SELECT count(*) FROM report_referrals f CROSS JOIN report_tasks t ON t.id=f.task_id
      WHERE f.target=p.target AND t.created_at>=? AND t.created_at<?) tasks,
    (SELECT count(DISTINCT t.report_id) FROM report_referrals f CROSS JOIN report_tasks t ON t.id=f.task_id
      WHERE f.target=p.target AND t.status='ready' AND t.created_at>=? AND t.created_at<?) successes,
    (SELECT json_group_object(day,n) FROM (
      SELECT day,sum(v) n FROM (
        SELECT day,views v FROM distribution_daily WHERE target=p.target AND day BETWEEN ? AND ?
        UNION ALL SELECT day,1 FROM report_views WHERE target=p.target AND channel IS NOT NULL AND day BETWEEN ? AND ?
      ) GROUP BY day
    )) daily
  FROM page p LEFT JOIN report_engagement e USING(target) ORDER BY cursor`

const distribution = () => ({
  views: 0, likes: 0, gainedViews: 0, added: 0, removed: 0, tasks: 0, reports: 0,
  channels: channels.map(channel => ({ channel, views: 0 })),
})
const totals = () => ({ known: 0, reports: 0, created: 0, uploaded: 0, ready: 0, failed: 0, deleted: 0 })
const flows = () => ({ views: 0, added: 0, removed: 0 })
const products = Object.keys(agentNames) as StatsAgent[]

export async function readStats(db: D1Database, range: StatsRange, after = 0, now = Date.now()): Promise<OperatorStats> {
  const seconds = Math.floor(now / 1000)
  const end = seconds + 1
  const today = Math.floor(seconds / daySeconds)
  const start = range === 'all' ? 0 : today - ({ today: 1, '7d': 7, '30d': 30 }[range] - 1)
  const since = start * daySeconds
  // Entire period totals, with at most one year of daily chart detail.
  const chart = Math.max(start, today - 365)
  const demo = officialShareId
  const query = (sql: string, ...args: (string | number)[]) => db.prepare(sql).bind(...args)
  const result = await db.batch([
    query(stock, demo, demo), query(agentStock), query(pending, seconds, seconds),
    query(activity, since, since, since, since, chart - 1, end, end),
    query(growth, chart - 1, since, end),
    query('SELECT max(day,?) dayKey,sum(deleted) n FROM deleted_daily WHERE day BETWEEN ? AND ? GROUP BY dayKey', chart - 1, start, today),
    query(traffic, start, today, start, today, demo, chart - 1, demo),
    query(referrals, demo, since, end),
    query(sources, after, since, end, since, end, chart, today, chart, today),
  ])
  type SeriesRow = { day: number, n: number, kind: keyof ReturnType<typeof totals> | 'active' | 'sharing', agent: StatsAgent }
  const rows = <T>(index: number) => result[index]!.results as T[]
  const s = rows<Record<'known' | 'users' | 'reports' | 'published' | 'views' | 'likes' | 'visited' | 'publicViews' | 'demoViews' | 'demoLikes' | 'started', number> & { earliest: number | null }>(0)[0]!
  if (!Number.isSafeInteger(s.started)) throw new Error('Missing coverage')
  const coverage = Math.floor(s.started / daySeconds)
  const businessDay = Math.min(coverage, Math.floor((s.earliest ?? seconds) / daySeconds))
  const first = range === 'all' ? Math.max(chart, businessDay) : chart
  const daily = Array.from({ length: today - first + 1 }, (_, i) => ({
    date: date(first + i), ...totals(), agents: Object.fromEntries(products.map(agent => [agent, 0])),
    distribution: first + i >= coverage ? flows() : null, demo: first + i >= coverage ? flows() : null,
  }))
  const agents = products.map((agent) => {
    const row = rows<{ agent: StatsAgent, users: number, reports: number, published: number, versions: number }>(1).find(r => r.agent === agent)
    return { agent, users: row?.users ?? 0, reports: row?.reports ?? 0, published: row?.published ?? 0,
      versions: row?.versions ?? 0, share: ratio(row?.reports ?? 0, s.reports), generated: 0 }
  })
  const period = { ...totals(), active: 0 }
  for (const { kind, day, n, agent } of [...rows<SeriesRow>(3), ...rows<SeriesRow>(4)]) {
    if (kind === 'sharing') continue
    period[kind] += n
    const point = daily[day - first]
    if (point && kind !== 'active') point[kind] += n
    if (kind === 'ready') {
      agents.find(item => item.agent === agent)!.generated += n
      if (point) point.agents[agent] = n
    }
  }
  for (const { dayKey, n } of rows<{ dayKey: number, n: number }>(5)) {
    period.deleted += n
    const point = daily[dayKey - first]
    if (point) point.deleted = n
  }
  const normal = { ...distribution(), views: s.views, likes: s.likes }
  const official = { ...distribution(), views: s.demoViews, likes: s.demoLikes }
  for (const row of rows<{ demo: number, bucket: number, channel: string, views: number, added: number, removed: number }>(6)) {
    const group = row.demo ? official : normal
    const point = daily[row.bucket - first]?.[row.demo ? 'demo' : 'distribution']
    group.gainedViews += row.views
    group.added += row.added
    group.removed += row.removed
    const channel = group.channels.find(c => c.channel === row.channel)
    if (channel) channel.views += row.views
    if (point) {
      point.views += row.views
      point.added += row.added
      point.removed += row.removed
    }
  }
  for (const row of rows<{ demo: number, tasks: number, reports: number }>(7)) {
    const group = row.demo ? official : normal
    group.tasks = row.tasks
    group.reports = row.reports
  }
  const list = rows<{ cursor: number, created: number, label: string, agent: StatsAgent, enabled: number | null, views: number, likes: number, tasks: number, successes: number, daily: string }>(8)
  const tasks = rows<Record<'waiting' | 'queued' | 'processing' | 'closed', number>>(2)[0]!
  return {
    timezone: 'UTC', range, dataUpdatedAt: new Date(now).toISOString(), coverageStart: date(coverage),
    coverageAt: new Date(s.started * 1000).toISOString(), businessStart: s.earliest === null ? null : date(Math.floor(s.earliest / daySeconds)),
    current: {
      known: s.known, users: s.users, reports: s.reports, published: s.published, private: s.reports - s.published,
      versions: agents.reduce((n, a) => n + a.versions, 0), perUser: ratio(s.reports, s.users),
      shareRate: ratio(s.published, s.reports), averageViews: ratio(s.publicViews, s.published), reach: ratio(s.visited, s.published),
      ...tasks, pending: tasks.waiting + tasks.queued + tasks.processing,
    },
    period: { ...period, regenerated: period.ready - period.reports, successRate: ratio(period.ready, period.ready + period.failed) },
    daily: daily.map(({ date, distribution, demo, deleted, ...business }, i) => ({
      date, distribution, demo, deleted: distribution ? deleted : null, business: first + i < businessDay ? null : business,
    })),
    agents, normal, official,
    sources: list.slice(0, pageSize).map(({ daily: json, cursor: _, created, ...row }) => {
      const counts = JSON.parse(json) as Record<string, number>
      return { ...row, daily: daily.map((_, i) => first + i < Math.max(coverage, created) ? null : counts[first + i] ?? 0) }
    }),
    next: list.length > pageSize ? list[pageSize - 1]!.cursor : null,
  }
}
