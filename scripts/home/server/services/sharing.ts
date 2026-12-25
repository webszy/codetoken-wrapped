import { z } from 'zod'
import { isShareId, shareLink } from '../../../../shared/wrapped/sharing.ts'
import { toPersonalLetterData } from '../../../../app/utils/report/letter-data.ts'
import { sha256 } from '../../credential.ts'
import { parseLetter } from '../../letters/content.ts'
import { currentReport, type Product } from '../../letters/scope.ts'
import type { LetterDB } from '../../letters/owner.ts'
import { checkedBody } from './report-body.ts'

export const sharingBody = z.union([
  z.strictObject({ isPublic: z.boolean(), version: z.int().positive().optional() }),
  z.strictObject({ letter: z.strictObject({
    id: z.uuidv4(), version: z.int().positive(), digest: z.string().regex(/^[a-f0-9]{64}$/), isPublic: z.boolean(),
  }) }),
])

interface Snapshot {
  shareId: string
  version: number
  agent: Product
  year: number
  report_json: string
  digest: string
  letters: string
}

interface LetterRow {
  id: string
  agent: Product
  digest: string
  language: string
  retrospective: string
  outlook: string
  isPublic: number
}

const ready = `${currentReport} AND rt.clerk_user_id=r.clerk_user_id AND rt.year=r.year
  AND rt.agent=r.agent AND r.agent<>'legacy' AND r.legacy_archived=0 AND s.report_version>0`

export const publicTarget = `${ready} AND r.share_id=? AND r.is_public=1`

const received = `FROM report_letters l JOIN letter_tasks t ON t.id=l.task_id
  AND t.report_id=l.report_id AND t.year=l.year AND t.agent=l.agent AND t.version=l.version
  WHERE l.report_id=r.id AND l.version=r.current_version AND l.year=r.year AND l.agent=r.agent
  AND t.clerk_user_id=r.clerk_user_id AND l.status='received' AND t.status='received'`

// Both permissions and the saved pointer must come from the same D1 snapshot.
// No history cursor, owner session or task identifier participates in public reads.
async function snapshot(db: LetterDB, target: { shareId: string } | { owner: string, id: string }) {
  const guest = 'shareId' in target
  const row = await db.prepare(`SELECT r.share_id AS shareId,r.agent,r.year,s.version,s.report_json,s.digest,
    (SELECT json_group_array(json_object('id',l.id,'agent',l.agent,'language',l.language,
      'retrospective',l.retrospective,'outlook',l.outlook,'digest',t.digest,'isPublic',l.is_public))
      ${received} ${guest ? 'AND l.is_public=1' : ''}) AS letters
    ${guest ? publicTarget : ready + ' AND r.clerk_user_id=? AND r.id=?'}`)
    .bind(...(guest ? [target.shareId] : [target.owner, target.id])).first<Snapshot>()
  if (!row || !isShareId(row.shareId)) return null
  try {
    const body = await checkedBody(row)
    const report = toPersonalLetterData(body)
    if (report.companions.length !== 1 || report.companions[0] !== row.agent) return null
    const letters = []
    for (const item of JSON.parse(row.letters) as LetterRow[]) {
      const { agent, language, retrospective, outlook } = item
      const text = parseLetter({ agent, language, retrospective, outlook })
      if (!text || agent !== row.agent || await sha256(JSON.stringify(text)) !== item.digest) continue
      letters.push({ id: item.id, digest: item.digest, isPublic: item.isPublic === 1, ...text })
    }
    return { row, report, letters }
  }
  catch {
    return null
  }
}

export async function publicReport(db: LetterDB, shareId: string) {
  if (!isShareId(shareId)) return null
  const data = await snapshot(db, { shareId })
  if (!data) return null
  // LetterData projects only display metrics. Never spread a stored report or receipt.
  return {
    report: data.report,
    letters: data.letters.filter(l => l.isPublic).map(({ agent, language, retrospective, outlook }) => ({
      agent, language, date: data.report.through, message: retrospective + '\n' + outlook,
    })),
  }
}

export async function reviewLetters(db: LetterDB, owner: string, id: string) {
  const data = await snapshot(db, { owner, id })
  return data && { version: data.row.version, letters: data.letters }
}

export async function changeSharing(db: LetterDB, owner: string, id: string, input: z.infer<typeof sharingBody>) {
  if ('letter' in input) {
    const letter = input.letter
    const data = await snapshot(db, { owner, id })
    const match = data?.letters.find(l => l.id === letter.id && l.digest === letter.digest)
    if (!data || !match || data.row.version !== letter.version) return null
    // Bind the reviewed bytes as well as the receipt. A concurrent edit, stop,
    // deletion or new version invalidates the approval before it can commit.
    const result = await db.prepare(`UPDATE report_letters SET is_public=?
      WHERE id=? AND report_id=? AND version=? AND language=? AND retrospective=? AND outlook=?
      AND EXISTS (SELECT 1 ${ready} AND r.id=? AND r.clerk_user_id=? AND r.is_public=1
        AND s.version=? AND EXISTS (SELECT 1 ${received} AND l.id=? AND t.digest=?))
      RETURNING id`)
      .bind(Number(letter.isPublic), letter.id, id, letter.version, match.language, match.retrospective,
        match.outlook, id, owner, letter.version, letter.id, letter.digest).first()
    return result ? { letter: { id: letter.id, version: letter.version, isPublic: letter.isPublic } } : null
  }

  // Never make revocation depend on parsing a potentially damaged report.
  const data = input.isPublic ? await snapshot(db, { owner, id }) : null
  if (input.isPublic && (!data || (input.version !== undefined && input.version !== data.row.version))) return null
  const row = await db.prepare(`UPDATE reports SET is_public=? WHERE id=? AND clerk_user_id=?
    AND deleting=0 AND year=2026 ${data ? `AND EXISTS (SELECT 1 ${ready}
      AND r.id=? AND s.version=? AND s.digest=? AND s.report_json=?)` : ''}
    RETURNING share_id AS shareId`)
    .bind(Number(input.isPublic), id, owner, ...(data ? [id, data.row.version, data.row.digest, data.row.report_json] : []))
    .first<{ shareId: string }>()
  return row ? { isPublic: input.isPublic, ...shareLink(row.shareId) } : null
}
