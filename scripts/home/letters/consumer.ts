import { sha256 } from '../credential.ts'
import type { Receipt } from '../submission.ts'
import { parseLetter } from './content.ts'
import { activeSlot } from './scope.ts'
import type { Status } from './scope.ts'

const matches = 'id=? AND message_id=? AND digest=? AND submitted_at=?'
const identity = (msg: Receipt) => [msg.taskId, msg.messageId, msg.digest, msg.submittedAt]

export async function processLetter(db: D1Database, msg: Receipt & { letter: unknown }) {
  const letter = parseLetter(msg.letter)
  if (!letter || await sha256(JSON.stringify(letter)) !== msg.digest) throw new Error('INVALID_LETTER')
  const keys = identity(msg)
  const status = db.prepare(`SELECT status FROM letter_tasks WHERE ${matches} AND agent=?`).bind(...keys, letter.agent)
  // The consumer can arrive before the producer records the send confirmation.
  const started = await db.prepare(`UPDATE letter_tasks SET status='processing', recovery_message_id=NULL, updated_at=unixepoch()
    WHERE ${matches} AND agent=? AND status IN ('awaiting_letter','queued') AND ${activeSlot}
    RETURNING id`).bind(...keys, letter.agent).first()
  if (!started) {
    const current = await status.first<{ status: Status }>()
    if (current?.status === 'received') return
    if (current && await db.prepare(`SELECT 1 FROM letter_tasks t JOIN reports r ON r.id=t.report_id
      WHERE t.id=? AND r.deleting=1`).bind(msg.taskId).first()) return
    if (!current) {
      const live = await db.prepare(`SELECT t.message_id AS messageId FROM letter_tasks t JOIN reports r
        ON r.id=t.report_id AND r.deleting=0 WHERE t.id=?`).bind(msg.taskId).first<{ messageId: string | null }>()
      if (!live || live.messageId !== msg.messageId) return
    }
    if (current?.status !== 'processing') throw new Error('INACTIVE_LETTER_TASK')
  }
  // The letter and its receipt commit together. Never write to the annual report.
  const results = await db.batch<{ status: Status }>([
    db.prepare(`INSERT INTO report_letters
      (id,task_id,report_id,year,version,agent,retrospective,outlook,language,created_at,updated_at)
      SELECT ?,id,report_id,year,version,agent,?,?,?,unixepoch(),unixepoch() FROM letter_tasks
      WHERE ${matches} AND agent=? AND status='processing' AND ${activeSlot}
      ON CONFLICT(report_id,version,agent) DO NOTHING`)
      .bind(crypto.randomUUID(), letter.retrospective, letter.outlook, letter.language, ...keys, letter.agent),
    db.prepare(`UPDATE letter_tasks SET status='received', recovery_message_id=NULL, updated_at=unixepoch()
      WHERE ${matches} AND status='processing' AND EXISTS (
        SELECT 1 FROM report_letters l WHERE l.report_id=letter_tasks.report_id AND l.version=letter_tasks.version
        AND l.agent=letter_tasks.agent AND l.task_id=letter_tasks.id)`).bind(...keys),
    status,
  ])
  if (results[2]?.results[0]?.status !== 'received') throw new Error('LETTER_NOT_PERSISTED')
}

export async function failLetter(db: D1Database, msg: Receipt) {
  await db.prepare(`UPDATE letter_tasks SET status='failed', recovery_message_id=NULL, updated_at=unixepoch()
    WHERE ${matches} AND EXISTS (SELECT 1 FROM reports WHERE id=letter_tasks.report_id AND deleting=0)
    AND status IN ('awaiting_letter','queued','processing')
    AND NOT EXISTS (SELECT 1 FROM report_letters l WHERE l.report_id=letter_tasks.report_id
      AND l.version=letter_tasks.version AND l.agent=letter_tasks.agent)`).bind(...identity(msg)).run()
}
