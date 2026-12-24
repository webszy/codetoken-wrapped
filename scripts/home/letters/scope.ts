import { sha256, randomToken, lifetimeSeconds } from '../credential.ts'
import type { letterTasks } from '../server/database/schema.ts'

import type { Product } from '../../../shared/wrapped/products.ts'

export { products } from '../../../shared/wrapped/products.ts'
export type { Product }
export type Status = typeof letterTasks.$inferSelect.status
export interface Scope {
  id: string
  clerkUserId: string
  reportId: string
  version: number
  year: number
  agent: Product
  tokenVersion: number
  expiresAt: number
}

export async function letterHash(scope: Scope, token: string) {
  return sha256(JSON.stringify(['letter_submission', scope.id, scope.clerkUserId, scope.reportId,
    scope.version, scope.year, scope.agent, scope.tokenVersion, scope.expiresAt, token]))
}

export async function issueLetter(scope: Omit<Scope, 'expiresAt'>, now = Date.now()) {
  const expiresAt = Math.floor(now / 1000) + lifetimeSeconds
  const token = 'ctl1_' + randomToken()
  return { expiresAt, token, hash: await letterHash({ ...scope, expiresAt }, token) }
}

// Derive products only from the published V1 inclusion list, never discovery or requested sources.
export const productSql = `CASE source.value
  WHEN 'codex' THEN 'codex' WHEN 'claude-code' THEN 'claude'
  WHEN 'antigravity-cli' THEN 'antigravity' WHEN 'antigravity-ide' THEN 'antigravity'
  WHEN 'grok-cli' THEN 'grok' END`

function publishedReport(version: '?' | 'r.current_version') {
  return `FROM reports r
    JOIN report_submissions s ON s.version=${version} AND s.report_id=r.id
    JOIN report_tasks rt ON rt.id=s.task_id AND rt.report_id=r.id AND rt.status='ready'
    WHERE r.deleting=0 AND r.status='ready' AND r.year=2026 AND s.report_json IS NOT NULL`
}

export const currentReport = publishedReport('r.current_version')
// Read-only owner queries must additionally bind the exact task and owner.
export const savedReport = publishedReport('?')

// Recheck the slot in the actual conditional write, fencing off a concurrent regeneration.
export const activeSlot = `EXISTS (SELECT 1 ${currentReport}
  AND r.id=letter_tasks.report_id AND r.clerk_user_id=letter_tasks.clerk_user_id
  AND (r.agent='legacy' OR r.agent=letter_tasks.agent)
  AND r.current_version=letter_tasks.version AND r.year=letter_tasks.year
  AND EXISTS (SELECT 1 FROM json_each(s.report_json,'$.selection.includedAgentIds') source
    WHERE ${productSql}=letter_tasks.agent))`
