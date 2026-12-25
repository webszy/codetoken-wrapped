import { validateReport } from '../../../../shared/wrapped/consistency.ts'
import { sha256 } from '../../credential.ts'
import type { LetterDB } from '../../letters/owner.ts'
import { currentReport, savedReport } from '../../letters/scope.ts'

// Resolve ownership, publication and the unlocking task in one database snapshot.
export async function getReportBody(db: LetterDB, owner: string, reportId: string, version: number, taskId: string, saved = false) {
  const source = saved ? savedReport : currentReport
  const row = await db.prepare(`SELECT s.report_json, s.digest, rt.year ${source}
    AND r.clerk_user_id=? AND r.id=? AND s.version=?
    AND rt.id=? AND rt.clerk_user_id=r.clerk_user_id AND rt.year=r.year`)
    .bind(...(saved ? [version] : []), owner, reportId, version, taskId)
    .first<{ report_json: string, digest: string, year: number }>()
  if (!row) return null
  const report = await checkedBody(row)
  return { reportId, version, taskId, report }
}

export async function checkedBody(row: { report_json: string, digest: string, year: number }) {
  // The consumer stores the exact normalized JSON covered by the receipt.
  if (await sha256(row.report_json) !== row.digest) throw new Error('INVALID_STORED_REPORT')
  const checked = validateReport(JSON.parse(row.report_json))
  if (!checked.ok || checked.report.metadata.year !== row.year || !checked.report.agents.length) {
    throw new Error('INVALID_STORED_REPORT')
  }
  return checked.report
}
