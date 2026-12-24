import type { LetterDB } from '../../letters/owner.ts'
import type { tasks } from '../database/schema.ts'

type Agent = typeof tasks.$inferSelect.agent
interface OverviewRow {
  reportId: string
  shareId: string
  currentTask: string | null
  currentVersion: number | null
  taskId: string | null
  agent: Agent
  status: 'awaiting_upload' | 'expired' | 'queued' | 'processing' | 'failed'
}

// One snapshot for the saved pointer and the most recent attempt per source.
// Never infer publication from the attempt order. Expired credentials can
// still belong to an awaiting_upload task that is eligible for reissue.
export async function reportOverview(db: LetterDB, owner: string) {
  const { results } = await db.prepare(`WITH mine AS (
      SELECT id, share_id, current_version, status FROM reports WHERE clerk_user_id=? AND year=2026
    ), attempts AS (
      SELECT t.id, t.agent, t.expires_at, t.status, i.sequence,
        row_number() OVER (PARTITION BY t.agent ORDER BY i.sequence DESC) AS position
      FROM mine r JOIN report_tasks t ON t.report_id=r.id
      JOIN report_intents i ON i.task_id=t.id
    )
    SELECT r.id AS reportId, r.share_id AS shareId, current.id AS currentTask, r.current_version AS currentVersion,
      a.id AS taskId, a.agent, CASE WHEN a.status='awaiting_upload' AND a.expires_at<=unixepoch()
        THEN 'expired' ELSE a.status END AS status
    FROM mine r LEFT JOIN report_submissions s ON s.version=r.current_version AND s.report_json IS NOT NULL
    LEFT JOIN report_tasks current ON current.id=s.task_id AND current.report_id=r.id
      AND current.status='ready' AND r.status='ready'
    LEFT JOIN attempts a ON a.position=1 AND a.status IN ('awaiting_upload','queued','processing','failed')
    ORDER BY a.sequence DESC`).bind(owner).all<OverviewRow>()
  const row = results[0]
  if (!row) return null
  return {
    reportId: row.reportId, year: 2026, shareId: row.shareId, path: '/r/' + row.shareId,
    current: row.currentTask && row.currentVersion ? { taskId: row.currentTask, version: row.currentVersion } : null,
    tasks: results.flatMap(({ taskId, agent, status }) => taskId ? [{ taskId, agent, status }] : []),
  }
}

interface VersionRow {
  taskId: string
  version: number
  agent: Agent
  generatedAt: string
  endAt: string
  timeZone: string
  totalTokens: number | null
  coverage: string
  tokenCoverage: string
  omittedRecords: number | null
  received: number
  isCurrent: number
}

const pageSize = 10

export async function reportHistory(db: LetterDB, owner: string, reportId: string, before?: number) {
  // Version is only a pagination cursor. The current flag always comes from reports.
  const { results } = await db.prepare(`WITH mine AS (
      SELECT id, current_version FROM reports WHERE clerk_user_id=? AND year=2026 AND id=?
    ), page AS (
      SELECT t.id AS taskId, t.agent, s.version FROM mine r
      JOIN report_tasks t ON t.report_id=r.id AND t.status='ready'
      JOIN report_submissions s ON s.task_id=t.id AND s.report_json IS NOT NULL
      WHERE s.version<=? ORDER BY s.version DESC LIMIT ?
    )
    SELECT p.taskId, p.agent, p.version, p.version=r.current_version AS isCurrent,
      json_extract(s.report_json,'$.metadata.generatedAt') AS generatedAt,
      json_extract(s.report_json,'$.metadata.endAt') AS endAt,
      json_extract(s.report_json,'$.metadata.timeZone') AS timeZone,
      json_extract(s.report_json,'$.summary.tokens.totalTokens') AS totalTokens,
      json_extract(s.report_json,'$.coverage.status') AS coverage,
      json_extract(s.report_json,'$.coverage.tokenCoverage.totalTokens') AS tokenCoverage,
      json_extract(s.report_json,'$.coverage.omittedRecords') AS omittedRecords,
      (SELECT count(*) FROM report_letters l JOIN letter_tasks lt ON lt.id=l.task_id AND lt.status='received'
        WHERE l.report_id=r.id AND l.version=p.version AND l.status='received') AS received
    FROM mine r LEFT JOIN page p ON true LEFT JOIN report_submissions s ON s.version=p.version
    ORDER BY p.version DESC`)
    .bind(owner, reportId, before === undefined ? Number.MAX_SAFE_INTEGER : before - 1, pageSize + 1).all<VersionRow>()
  if (!results.length) return null
  const versions = results.slice(0, pageSize).filter(row => row.taskId).map(row => ({ ...row, isCurrent: !!row.isCurrent }))
  return { reportId, year: 2026, versions, next: results.length > pageSize ? versions.at(-1)!.version : null }
}
