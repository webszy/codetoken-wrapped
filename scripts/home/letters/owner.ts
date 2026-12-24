import { recoverySeconds } from '../recovery.ts'
import { activeSlot, currentReport, savedReport, issueLetter, products, productSql } from './scope.ts'
import type { Scope, Product, Status } from './scope.ts'

// The same service runs behind Clerk in Nitro and against isolated test fixtures.
export interface LetterDB {
  prepare: (sql: string) => {
    bind: (...args: (string | number)[]) => {
      first: <T>() => Promise<T | null>
      all: <T>() => Promise<{ results: T[] }>
    }
  }
}

interface Slot {
  archived: number
  isCurrent: number
  version: number
  agent: Product | null
  taskId: string | null
  status: Status | null
  tokenVersion: number | null
  stale: number
  reserved: number
  expiresAt: number | null
  language: string | null
  retrospective: string | null
  outlook: string | null
}

export async function collection(db: LetterDB, owner: string, reportId: string, saved?: { taskId: string, version: number }) {
  const source = saved ? savedReport + ' AND rt.id=?' : currentReport
  // A left join preserves ready reports with no supported products.
  const { results } = await db.prepare(`WITH current AS (
      SELECT r.agent, (r.agent='legacy') AS archived, s.version, s.version=r.current_version AS isCurrent, json_extract(s.report_json,'$.selection.includedAgentIds') AS ids
      ${source} AND r.id=? AND r.clerk_user_id=?
    ), slots AS (SELECT DISTINCT ${productSql} AS product FROM current,json_each(current.ids) source
      WHERE current.agent='legacy' OR current.agent=${productSql})
    SELECT c.archived, c.version, c.isCurrent, a.product AS agent, t.id AS taskId, t.status, t.token_version AS tokenVersion,
      t.expires_at AS expiresAt, t.message_id IS NOT NULL AS reserved,
      (t.status IN ('queued','processing') AND (t.recovery_message_id=t.message_id
        OR t.updated_at<=unixepoch()-${recoverySeconds})) AS stale, l.language, l.retrospective, l.outlook
    FROM current c LEFT JOIN slots a ON a.product IS NOT NULL
    LEFT JOIN letter_tasks t ON t.report_id=? AND t.version=c.version AND t.agent=a.product
    LEFT JOIN report_letters l ON l.task_id=t.id AND l.report_id=t.report_id AND l.version=c.version
      AND l.agent=t.agent AND t.status='received' AND l.status='received'`)
    .bind(...(saved ? [saved.version, saved.taskId] : []), reportId, owner, reportId).all<Slot>()
  if (!results[0]) return null
  const slots = products.flatMap((agent) => {
    const row = results.find(r => r.agent === agent)
    if (!row) return []
    const { taskId, tokenVersion, expiresAt, language, retrospective, outlook } = row
    const status = row.status ?? 'awaiting_letter'
    return [{
      agent, status, taskId, tokenVersion,
      canReplace: !row.archived && !!taskId && (status === 'awaiting_letter' || status === 'failed' || !!row.stale),
      recoverable: !row.archived && (status === 'failed' || !!row.stale || (status === 'awaiting_letter' && !!row.reserved)),
      expiresAt: expiresAt && status === 'awaiting_letter' ? new Date(expiresAt * 1000).toISOString() : null,
      letter: status === 'received' ? { language, retrospective, outlook } : null,
    }]
  })
  return { reportId, readOnly: !!results[0].archived, year: 2026, version: results[0].version, expected: slots.length,
    ...(saved && { isCurrent: !!results[0].isCurrent }),
    received: slots.filter(slot => slot.status === 'received').length, slots }
}

export async function createLetterTask(db: LetterDB, owner: string, reportId: string, version: number, agent: Product) {
  const current = await collection(db, owner, reportId)
  if (!current) return { error: 'NOT_FOUND' } as const
  if (current.readOnly) return { error: 'LEGACY_READ_ONLY' } as const
  if (current.version !== version) return { error: 'VERSION_CONFLICT' } as const
  const slot = current.slots.find(s => s.agent === agent)
  if (!slot) return { error: 'AGENT_NOT_INCLUDED' } as const
  if (slot.status === 'received') return { error: 'ALREADY_RECEIVED' } as const
  const id = crypto.randomUUID()
  const credential = await issueLetter({ id, clerkUserId: owner, reportId, year: 2026, version, agent, tokenVersion: 1 })
  const row = await db.prepare(`INSERT INTO letter_tasks
    (id,report_id,clerk_user_id,year,version,agent,token_hash,expires_at,created_at,updated_at)
    SELECT ?,r.id,r.clerk_user_id,r.year,r.current_version,?,?,?,unixepoch(),unixepoch()
    ${currentReport} AND r.id=? AND r.clerk_user_id=? AND r.current_version=? AND r.agent<>'legacy'
    AND r.agent=? AND EXISTS (SELECT 1 FROM json_each(s.report_json,'$.selection.includedAgentIds') source WHERE ${productSql}=?)
    ON CONFLICT(report_id,version,agent) DO NOTHING RETURNING id`)
    .bind(id, agent, credential.hash, credential.expiresAt, reportId, owner, version, agent, agent).first<{ id: string }>()
  if (!row) {
    const latest = await collection(db, owner, reportId)
    const existing = latest?.slots.find(s => s.agent === agent)
    if (latest?.version !== version || !existing?.taskId) return { error: 'VERSION_CONFLICT' } as const
    if (existing.status === 'received') return { error: 'ALREADY_RECEIVED' } as const
    return { taskId: existing.taskId, agent, version, reportId, status: existing.status, reused: true,
      tokenVersion: existing.tokenVersion, expiresAt: existing.expiresAt }
  }
  return { taskId: id, agent, version, reportId, status: 'awaiting_letter', reused: false,
    tokenVersion: 1, expiresAt: new Date(credential.expiresAt * 1000).toISOString(), submissionToken: credential.token }
}

export async function renewLetterTask(
  db: LetterDB, owner: string, id: string, tokenVersion: number, mode: 'renew' | 'replace' = 'renew',
) {
  const scope = await db.prepare(`SELECT id, clerk_user_id AS clerkUserId, report_id AS reportId, year, version, agent,
    coalesce(message_id,'') AS previous, status FROM letter_tasks WHERE id=? AND clerk_user_id=? AND ${activeSlot}
      AND EXISTS (SELECT 1 FROM reports WHERE id=letter_tasks.report_id AND agent<>'legacy')`)
    .bind(id, owner).first<Scope & { previous: string, status: Status }>()
  if (!scope) return { error: 'NOT_FOUND' } as const
  const credential = await issueLetter({ ...scope, tokenVersion: tokenVersion + 1 })
  // Ordinary rotation preserves a pending receipt. A replacement retires
  // the entire delivery identity before admitting a new digest and UUID.
  const replace = mode === 'replace'
  const reset = replace || scope.status === 'failed'
  const row = await db.prepare(`UPDATE letter_tasks SET token_hash=?, token_version=token_version+1, expires_at=?,
    ${reset ? 'message_id=NULL,digest=NULL,submitted_at=NULL,dispatch_until=NULL,recovery_message_id=NULL,' : ''}
    status='awaiting_letter', updated_at=unixepoch()
    WHERE id=? AND clerk_user_id=? AND token_version=? AND ${activeSlot}
    AND coalesce(message_id,'')=? AND status=?
    AND (status='failed' OR (status='awaiting_letter' AND (?=1 OR coalesce(dispatch_until,0)<=unixepoch()))
      OR (?=1 AND status IN ('queued','processing')
        AND (recovery_message_id=message_id OR updated_at<=unixepoch()-${recoverySeconds})))
    AND NOT EXISTS (SELECT 1 FROM report_letters l WHERE l.report_id=letter_tasks.report_id
      AND l.version=letter_tasks.version AND l.agent=letter_tasks.agent)
    RETURNING id`).bind(credential.hash, credential.expiresAt, id, owner, tokenVersion,
    scope.previous, scope.status, Number(replace), Number(replace)).first()
  if (!row) return { error: 'TASK_CONFLICT' } as const
  return { taskId: id, reportId: scope.reportId, version: scope.version, agent: scope.agent, status: 'awaiting_letter',
    tokenVersion: tokenVersion + 1, expiresAt: new Date(credential.expiresAt * 1000).toISOString(), submissionToken: credential.token }
}
