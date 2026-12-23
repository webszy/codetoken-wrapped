import { validateReport } from '../../shared/wrapped/consistency.ts'
import { reportByteLimit, utf8Bytes } from '../../shared/wrapped/size.ts'
import type { tasks } from './server/database/schema.ts'
import { sha256 } from './credential.ts'

export const messageByteLimit = 120000
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export type Task = Pick<typeof tasks.$inferSelect, 'id' | 'agent' | 'year' | 'status' | 'clerkUserId'>
export interface Receipt {
  messageId: string
  taskId: string
  digest: string
  submittedAt: number
}

const selection = {
  all: [], codex: ['codex'], claude: ['claude-code'], grok: ['grok-cli'],
  antigravity: ['antigravity-cli', 'antigravity-ide'],
}

export async function normalize(input: unknown, task: Pick<Task, 'year' | 'agent'>) {
  const result = validateReport(input)
  if (!result.ok) return { error: 'INVALID_REPORT' } as const
  const { report } = result
  const expected: string[] = selection[task.agent]
  const { mode, selectedAgentIds } = report.selection
  if (task.year !== 2026 || report.metadata.year !== task.year
    || mode !== (task.agent === 'all' ? 'auto' : 'selected')
    || selectedAgentIds.length !== expected.length || !selectedAgentIds.every(id => expected.includes(id))) {
    return { error: 'SCOPE_MISMATCH' } as const
  }
  // V1 diagnostics with no observations remain valid locally. Consistency
  // already requires real evidence (including zero or sessions) per included row.
  const json = JSON.stringify(report)
  if (utf8Bytes(json) > reportByteLimit) return { error: 'REPORT_TOO_LARGE' } as const
  const digest = await sha256(json)
  if (!report.agents.length) return { error: 'NO_USABLE_DATA', digest } as const
  return { json, report, digest }
}

// This update can race a fast consumer. Never rewind processing or ready.
// Receipt identity is immutable across network retries.
export function markQueued(db: D1Database, receipt: Receipt) {
  return db.prepare(`UPDATE report_tasks SET status='queued', token_hash=NULL, updated_at=unixepoch()
    WHERE id=? AND status='awaiting_upload' AND EXISTS (
      SELECT 1 FROM report_submissions WHERE task_id=report_tasks.id AND message_id=? AND digest=? AND submitted_at=?
    )`).bind(receipt.taskId, receipt.messageId, receipt.digest, receipt.submittedAt)
}
