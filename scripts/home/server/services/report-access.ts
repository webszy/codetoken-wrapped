import { shareLink } from '../../../../shared/wrapped/sharing.ts'
import type { LetterDB } from '../../letters/owner.ts'
import type { reports, tasks } from '../database/schema.ts'

type Agent = typeof tasks.$inferSelect.agent
interface OverviewRow {
  reportId: string
  shareId: string
  isPublic: number
  views: number
  likes: number
  currentTask: string | null
  currentVersion: number | null
  reportVersion: number | null
  taskId: string | null
  reportAgent: typeof reports.$inferSelect.agent
  deleting: number
  totalTokens: number | null
  activeDays: number | null
  archived: number
  legacyTasks: string | null
  agent: Agent
  status: 'awaiting_upload' | 'expired' | 'queued' | 'processing' | 'failed'
}

// One snapshot for the saved pointer and the most recent attempt per report.
// Never infer publication from the attempt order. Expired credentials can
// still belong to an awaiting_upload task that is eligible for reissue.
export async function reportOverviews(db: LetterDB, owner: string) {
  const { results } = await db.prepare(`SELECT r.id AS reportId, r.agent AS reportAgent, (r.agent='legacy') AS archived,
      CASE WHEN r.agent='legacy' AND r.deleting=0 THEN (
        SELECT json_group_array(json_object('taskId',id,'agent',agent,'status',status,'expired',expired))
        FROM (SELECT id,agent,status,expires_at<=unixepoch() AS expired
          FROM report_tasks INDEXED BY tasks_active_report_agent
          WHERE report_id=r.id AND status IN ('awaiting_upload','queued','processing')
          ORDER BY agent LIMIT 5)
      ) END AS legacyTasks,
      coalesce(e.views,0) AS views,coalesce(e.likes,0) AS likes,
      r.deleting,r.is_public AS isPublic,r.share_id AS shareId, current.id AS currentTask,r.current_version AS currentVersion,
      s.report_version AS reportVersion,json_extract(s.report_json,'$.summary.tokens.totalTokens') AS totalTokens,
      json_extract(s.report_json,'$.activity.activeDays') AS activeDays,a.id AS taskId,a.agent,
      CASE WHEN a.status='awaiting_upload' AND a.expires_at<=unixepoch() THEN 'expired' ELSE a.status END AS status
    FROM reports r LEFT JOIN report_engagement e ON e.target=r.share_id
    LEFT JOIN report_submissions s ON s.version=r.current_version AND s.report_id=r.id
    LEFT JOIN report_tasks current ON current.id=s.task_id AND current.report_id=r.id AND current.status='ready'
    LEFT JOIN report_tasks a ON a.id=r.latest_task_id AND a.report_id=r.id AND r.deleting=0
      AND a.status IN ('awaiting_upload','queued','processing','failed')
    WHERE r.clerk_user_id=? AND r.year=2026 ORDER BY r.agent LIMIT 5`).bind(owner).all<OverviewRow>()
  return results.map(overview)
}

function overview(row: OverviewRow) {
  // The partial unique index permits at most one active task for each of
  // All + four products. A terminal latest attempt cannot mask this set.
  const active: { taskId: string, agent: Agent, status: OverviewRow['status'], expired: number }[] =
    row.legacyTasks ? JSON.parse(row.legacyTasks) : []
  return {
    reportId: row.reportId, agent: row.reportAgent, readOnly: !!row.archived,
    deleting: !!row.deleting, totalTokens: row.totalTokens, activeDays: row.activeDays,
    views: row.views, likes: row.likes,
    year: 2026, isPublic: row.isPublic === 1 && !row.deleting, ...shareLink(row.shareId),
    current: row.currentTask && row.currentVersion ? { taskId: row.currentTask, version: row.currentVersion, reportVersion: row.reportVersion } : null,
    tasks: row.archived ? active.map(({ expired, ...task }) => ({
      ...task, credentialExpired: !!expired, canCancel: false, recoverable: false,
    })) : row.taskId ? [{ taskId: row.taskId, agent: row.agent, status: row.status }] : [],
  }
}

interface VersionRow {
  reportVersion: number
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
      SELECT id, current_version FROM reports WHERE clerk_user_id=? AND year=2026 AND id=? AND deleting=0
    ), page AS (
      SELECT t.id AS taskId, t.agent, s.version FROM mine r
      JOIN report_submissions s ON s.report_id=r.id AND s.report_json IS NOT NULL
      JOIN report_tasks t ON t.id=s.task_id AND t.report_id=r.id AND t.status='ready'
      WHERE s.version<=? ORDER BY s.version DESC LIMIT ?
    )
    SELECT p.taskId, p.agent, p.version, s.report_version AS reportVersion, p.version=r.current_version AS isCurrent,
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
