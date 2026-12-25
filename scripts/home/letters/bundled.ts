import { randomToken, sha256 } from '../credential.ts'
import type { Receipt } from '../submission.ts'
import type { parseLetter } from './content.ts'

export type BundledLetter = NonNullable<ReturnType<typeof parseLetter>>

// Keep the V1 digest unchanged for old readers. A combined delivery has a
// content-bound ID instead of a random UUID. Neither the text nor the choice
// to include a letter can change on retries, even after a lost Queue response.
export function combinedId(taskId: string, letter: BundledLetter) {
  return sha256(JSON.stringify(['report_with_letter', taskId, letter]))
}

// Run inside the report's D1 publication batch, before processing -> ready.
// There is no redeemable letter token. This terminal receipt only backs
// existing owner, history, reconciliation and deletion queries.
export async function saveBundledLetter(db: D1Database, receipt: Receipt, letter: BundledLetter) {
  const id = crypto.randomUUID()
  const digest = await sha256(JSON.stringify(letter))
  return [
    db.prepare(`INSERT INTO letter_tasks
      (id, report_id, version, year, agent, clerk_user_id, status, token_hash, expires_at,
       message_id, digest, submitted_at, dispatch_until, created_at, updated_at)
      SELECT ?, t.report_id, s.version, t.year, t.agent, t.clerk_user_id, 'received', ?, unixepoch()+1,
        s.message_id, ?, s.submitted_at, s.dispatch_until, unixepoch(), unixepoch()
      FROM report_tasks t JOIN report_submissions s ON s.task_id=t.id AND s.report_id=t.report_id
      WHERE t.id=? AND t.status='processing' AND s.message_id=? AND s.report_json IS NOT NULL AND t.agent=?`)
      .bind(id, randomToken(), digest, receipt.taskId, receipt.messageId, letter.agent),
    db.prepare(`INSERT INTO report_letters
      (id, task_id, report_id, year, version, agent, retrospective, outlook, language, created_at, updated_at)
      SELECT ?, id, report_id, year, version, agent, ?, ?, ?, unixepoch(), unixepoch()
      FROM letter_tasks WHERE id=?`)
      .bind(crypto.randomUUID(), letter.retrospective, letter.outlook, letter.language, id),
  ]
}
