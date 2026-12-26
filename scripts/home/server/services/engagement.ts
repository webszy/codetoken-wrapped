import { channelCode } from '../../../../shared/wrapped/distribution.ts'
import { isShareId, officialShareId, type Engagement } from '../../../../shared/wrapped/sharing.ts'
import { accountHash, visitorHash } from '../../credential.ts'
import { publicTarget } from './sharing.ts'

export type Visitor = { userId: string } | { anonymous: string }
type Action = 'read' | 'view' | { liked: boolean }

interface Row {
  views: number
  likes: number
  liked: number
  needsView: number
}

// Separate identity domains and scope the stored digest to this report only.
export async function engage(db: D1Database, target: string, visitor: Visitor, action: Action, now = Date.now(), channel?: string) {
  if (target !== officialShareId && !isShareId(target)) return null
  const account = 'userId' in visitor ? visitor.userId : ''
  const key = await visitorHash(target, visitor)
  const day = Math.floor(now / 86400000)
  // Resolve eligibility *inside* each statement, including the actual write.
  // The independent snapshot has no verified Clerk owner.
  const eligible = target === officialShareId
    ? 'SELECT ? AS target, 0 AS own'
    : `SELECT r.share_id AS target, r.clerk_user_id=? AS own ${publicTarget}`
  const args = target === officialShareId ? [target] : [account, target]
  const source = account
    ? `SELECT * FROM (${eligible}) WHERE NOT EXISTS (SELECT 1 FROM account_deletions WHERE owner_hash=?)`
    : eligible
  if (account) args.push(await accountHash(account))
  const read = db.prepare(`SELECT coalesce(e.views,0) views, coalesce(e.likes,0) likes,
      EXISTS (SELECT 1 FROM report_likes WHERE target=p.target AND visitor=?) liked,
      NOT p.own AND NOT EXISTS (SELECT 1 FROM report_views WHERE target=p.target AND visitor=? AND day=?) needsView
    FROM (${source}) p LEFT JOIN report_engagement e ON e.target=p.target`).bind(key, key, day, ...args)

  let recorded = false
  let row: Row | null | undefined
  if (action === 'read') row = await read.first<Row>()
  else {
    // D1 batch commits the relation, trigger-maintained aggregate and response
    // snapshot together. Repeating the same desired state is a no-op.
    const write = action === 'view'
      ? db.prepare(`INSERT INTO report_views(target,visitor,day,channel,recorded_at)
          SELECT target,?,?,?,? FROM (${source}) WHERE own=0
          ON CONFLICT(target,visitor,day) DO NOTHING RETURNING 1`).bind(key, day, channelCode(channel), Math.floor(now / 1000), ...args)
      : action.liked
        ? db.prepare(`INSERT INTO report_likes(target,visitor)
            SELECT target,? FROM (${source}) WHERE true
            ON CONFLICT(target,visitor) DO NOTHING`).bind(key, ...args)
        : db.prepare(`DELETE FROM report_likes WHERE target=(SELECT target FROM (${source})) AND visitor=?`)
            .bind(...args, key)
    const result = await db.batch<Row>([write, read])
    recorded = action === 'view' && result[0]!.results.length === 1
    row = result[1]!.results[0]
  }
  if (!row) return null
  const data: Engagement = { views: row.views, likes: row.likes, liked: !!row.liked }
  return { data, needsView: !!row.needsView, ...(recorded && { recorded }) }
}
