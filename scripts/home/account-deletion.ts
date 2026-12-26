import { accountHash, visitorHash } from './credential.ts'
import { cleanDeletedReport } from './report-deletion.ts'
import { retireViews } from './view-retention.ts'

type RemoveUser = (owner: string) => Promise<void>
type Job = { clerk_user_id: string, cursor: string, lease: number }
type Status = 'deleted' | 'pending'

// Bound work per invocation. Large histories also progress via the existing
// report cleaner. Both paths use the same per-report leases and transactions.
async function clearReports(db: D1Database, owner: string) {
  const { results } = await db.prepare(`SELECT id FROM reports WHERE clerk_user_id=? AND deleting=1
    ORDER BY year,agent LIMIT 6`).bind(owner).all<{ id: string }>()
  for (const { id } of results) await cleanDeletedReport(db, id)
  return !await db.prepare('SELECT 1 FROM reports WHERE clerk_user_id=? LIMIT 1').bind(owner).first()
}

// There is deliberately no cross-report visitor identifier. Scan all targets,
// including private reports and the official demo, in primary-key order. The
// account fence in engage() prevents inserts behind the cursor.
async function clearVisits(db: D1Database, job: Job) {
  const matches = `(target,visitor) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?))`
  let cursor = job.cursor
  for (let page = 0; page < 4; page++) {
    const { results } = await db.prepare('SELECT target FROM report_engagement WHERE target>? ORDER BY target LIMIT 256')
      .bind(cursor).all<{ target: string }>()
    if (!results.length) return true
    const keys = JSON.stringify(await Promise.all(results.map(async ({ target }) =>
      [target, await visitorHash(target, { userId: job.clerk_user_id })])))
    const next = results.at(-1)!.target
    const batch = await db.batch([
      ...retireViews(db, 'SELECT rowid FROM report_views WHERE ' + matches, keys),
      // Existing triggers maintain likes and the anonymous daily delta.
      db.prepare('DELETE FROM report_likes WHERE ' + matches).bind(keys),
      db.prepare(`UPDATE account_deletions SET cursor=? WHERE clerk_user_id=? AND lease=? AND cursor=?
        RETURNING cursor`).bind(next, job.clerk_user_id, job.lease, cursor),
    ])
    if (!batch.at(-1)!.results.length) return false
    if (results.length < 256) return true
    cursor = next
  }
  return false
}

async function advance(db: D1Database, hash: string, remove: RemoveUser, scheduled: boolean): Promise<Status> {
  const job = await db.prepare(`UPDATE account_deletions SET lease=unixepoch()+120,due=unixepoch()+120
    WHERE owner_hash=? AND clerk_user_id IS NOT NULL AND lease<=unixepoch() AND (?=0 OR due<=unixepoch())
    RETURNING clerk_user_id,cursor,lease`).bind(hash, Number(scheduled)).first<Job>()
  if (!job) {
    const done = await db.prepare('SELECT 1 FROM account_deletions WHERE owner_hash=? AND clerk_user_id IS NULL').bind(hash).first()
    return done ? 'deleted' : 'pending'
  }
  try {
    if (await accountHash(job.clerk_user_id) !== hash) throw new Error('INVALID_DELETION_JOB')
    if (await clearReports(db, job.clerk_user_id) && await clearVisits(db, job)) {
      // Check ownership of the lease and the maintenance fence immediately
      // before crossing the service boundary. Retry even on lost acknowledgments.
      const claimed = await db.prepare(`SELECT 1 FROM account_deletions WHERE owner_hash=? AND lease=? AND lease>unixepoch()
        AND (SELECT writes_blocked FROM home_control WHERE id=1)=0`).bind(hash, job.lease).first()
      if (!claimed) return 'pending'
      await remove(job.clerk_user_id)
      // Erase the last raw ID. Only a short replay guard outlives Clerk's JWTs.
      const done = await db.prepare(`UPDATE account_deletions SET clerk_user_id=NULL,cursor='',lease=0,due=unixepoch()+900
        WHERE owner_hash=? AND lease=? RETURNING 1`).bind(hash, job.lease).first()
      if (done) return 'deleted'
    }
  }
  catch {
    // The external request may already have succeeded. Never log SDK, SQL or user data.
    console.warn('account_cleanup_incomplete')
  }
  await db.prepare(`UPDATE account_deletions SET lease=0,due=unixepoch()+60
    WHERE owner_hash=? AND lease=?`).bind(hash, job.lease).run()
  return 'pending'
}

export async function deleteAccount(db: D1Database, owner: string, remove: RemoveUser): Promise<Status> {
  const hash = await accountHash(owner)
  // D1 commits the account lock, revocation and upload freeze together across
  // every year and agent. A repeated request never restarts an existing job.
  await db.batch([
    db.prepare(`INSERT INTO account_deletions(owner_hash,clerk_user_id,due)
      VALUES(?,?,unixepoch()) ON CONFLICT(owner_hash) DO NOTHING`).bind(hash, owner),
    db.prepare(`UPDATE reports SET deleting=1,current_version=NULL,is_public=0,status='draft',
      delete_started=unixepoch(),delete_due=unixepoch() WHERE clerk_user_id=? AND deleting=0`).bind(owner),
  ])
  try { return await advance(db, hash, remove, false) }
  catch { return 'pending' }
}

export async function resumeAccountDeletions(db: D1Database, remove: RemoveUser) {
  await db.prepare(`DELETE FROM account_deletions WHERE owner_hash IN (SELECT owner_hash FROM account_deletions
    WHERE due<=unixepoch() AND clerk_user_id IS NULL ORDER BY due LIMIT 500)`).bind().run()
  const { results } = await db.prepare(`SELECT owner_hash FROM account_deletions
    WHERE due<=unixepoch() AND clerk_user_id IS NOT NULL ORDER BY due,owner_hash LIMIT 5`).bind().all<{ owner_hash: string }>()
  let completed = 0
  for (const { owner_hash } of results) {
    try {
      if (await advance(db, owner_hash, remove, true) === 'deleted') completed++
    }
    catch { console.warn('account_cleanup_failed') }
  }
  return { attempted: results.length, completed }
}
