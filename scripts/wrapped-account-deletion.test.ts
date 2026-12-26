import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drizzle } from 'drizzle-orm/d1'
import { officialShareId as demo } from '../shared/wrapped/sharing.ts'
import { deleteAccount, resumeAccountDeletions } from './home/account-deletion.ts'
import { sha256 } from './home/credential.ts'
import { createLetterTask } from './home/letters/owner.ts'
import { uploadLetter } from './home/letters/upload.ts'
import { deadQueue } from './home/recovery.ts'
import { engage } from './home/server/services/engagement.ts'
import { reportHistory, reportOverviews } from './home/server/services/report-access.ts'
import { createTask } from './home/server/services/report-tasks.ts'
import { changeSharing, publicReport, reviewLetters } from './home/server/services/sharing.ts'
import { sharingFixture } from './home/sharing-fixture.ts'
import { synthetic } from './home/synthetic.ts'
import { sample } from './home/synthetic-letters.ts'
import { fixture } from './home/test-fixture.ts'
import { upload } from './home/upload.ts'

test('all agents, years, versions, letters and inbound and outbound attribution are removed before Clerk', async (t) => {
  const f = await sharingFixture(t)
  const { db, sql, owner, reportId, shareId } = f
  const orm = drizzle(db)
  await f.save(f.task, 2)
  await f.save(await f.create(), 3)
  await f.save(await f.create('claude'), 4)
  const second = await f.summary('claude')
  await f.share(true)
  await changeSharing(db, owner, second.reportId, { isPublic: true })
  const { version, letters } = (await reviewLetters(db, owner, reportId))!
  const { id, digest } = letters[0]!
  await changeSharing(db, owner, reportId, { letter: { version, id, digest, isPublic: true } })
  assert.equal((await f.guest())?.letters.length, 1)
  assert.equal((await reportHistory(db, owner, reportId))?.versions.length, 2)
  assert.ok(await publicReport(db, second.shareId))
  sql.prepare(`INSERT INTO reports(id,share_id,clerk_user_id,year,agent,legacy_archived,created_at,updated_at)
    VALUES ('old','old-share',?,2025,'legacy',1,0,0)`).run(owner)

  const other = await createTask(orm, 'unrelated', 'claude')
  await f.save(other, 5)
  const link = (await changeSharing(db, 'unrelated', other.reportId, { isPublic: true }))!
  assert.ok('shareId' in link)
  const before = await publicReport(db, link.shareId)
  assert.ok(before)
  const visitor = { anonymous: crypto.randomUUID() }
  for (const target of [shareId, second.shareId, link.shareId, demo]) {
    await engage(db, target, visitor, 'view')
    await engage(db, target, visitor, { liked: true })
  }
  for (const target of [link.shareId, demo]) {
    await engage(db, target, { userId: owner }, 'view')
    await engage(db, target, { userId: owner }, { liked: true })
  }
  const referral = sql.prepare('INSERT INTO report_referrals(task_id,target) VALUES (?,?)')
  referral.run(other.taskId, shareId)
  referral.run(f.task.taskId, link.shareId)
  referral.run(f.id, demo)
  const removed: string[] = []
  const outcome = await deleteAccount(db, owner, async (userId) => {
    removed.push(userId)
    for (const table of ['reports', 'report_tasks', 'letter_tasks']) {
      assert.equal(sql.prepare(`SELECT 1 FROM ${table} WHERE clerk_user_id=?`).get(owner), undefined)
    }
    for (const table of ['report_submissions', 'report_letters']) {
      assert.equal(sql.prepare(`SELECT 1 FROM ${table} WHERE report_id<>?`).get(other.reportId), undefined)
    }
    assert.equal(sql.prepare('SELECT count(*) n FROM report_intents').get()!.n, 2)
    for (const table of ['report_engagement', 'report_views', 'report_likes', 'distribution_daily']) {
      assert.equal(sql.prepare(`SELECT 1 FROM ${table} WHERE target IN (?,?)`).get(shareId, second.shareId), undefined)
    }
    assert.deepEqual(sql.prepare('SELECT task_id FROM report_referrals').all().map(r => r.task_id), [f.id])
    for (const target of [link.shareId, demo]) {
      for (const table of ['report_views', 'report_likes']) {
        assert.equal(sql.prepare(`SELECT count(*) n FROM ${table} WHERE target=?`).get(target)!.n, 1)
      }
      const daily = sql.prepare(`SELECT sum(views) views,sum(added)-sum(removed) likes
        FROM distribution_daily WHERE target=?`).get(target)!
      assert.deepEqual([daily.views, daily.likes], [1, 1])
      assert.deepEqual((await engage(db, target, visitor, 'read'))?.data, { views: 2, likes: 1, liked: true })
    }
  })
  assert.equal(outcome, 'deleted')
  assert.deepEqual(removed, [owner])
  assert.equal(await f.guest(), null)
  assert.equal(await publicReport(db, second.shareId), null)
  assert.equal(await reportHistory(db, owner, reportId), null)
  assert.deepEqual(await publicReport(db, link.shareId), before)
  assert.equal(sql.prepare('SELECT count(*) n FROM retired_report_ids').get()!.n, 3)
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])

  const fresh = 'new-clerk-id'
  assert.deepEqual(await reportOverviews(db, fresh), [])
  await createTask(orm, fresh, 'codex')
  const [summary] = await reportOverviews(db, fresh)
  assert.ok(summary)
  assert.notEqual(summary.reportId, reportId)
  assert.notEqual(summary.shareId, shareId)
  assert.deepEqual([summary.current, summary.isPublic, summary.likes, summary.views], [null, false, 0, 0])
  assert.equal((await engage(db, demo, { userId: fresh }, 'read'))?.data.liked, false)
  assert.equal(await f.guest(), null)
})

test('interrupted physical deletion immediately revokes sharing, both upload credentials and queue replays', async (t) => {
  const f = await sharingFixture(t)
  const { sql, db } = f
  const second = await createTask(drizzle(db), 'owner', 'claude')
  await f.save(second, 2)
  const link = (await changeSharing(db, 'owner', second.reportId, { isPublic: true }))!
  assert.ok('shareId' in link && await publicReport(db, link.shareId))
  const report = JSON.stringify(synthetic(1, 1, false, 2))
  assert.equal((await f.post(report)).status, 202)
  await f.deliver()
  const annual = (await reportOverviews(db, 'owner')).find(row => row.reportId === 'annual')!
  const ticket = await createLetterTask(db, 'owner', 'annual', annual.current!.version, 'codex')
  assert.ok(ticket.submissionToken)
  const pending = await createTask(drizzle(db), 'owner', 'codex', new Date(), 'annual')
  assert.ok(pending.submissionToken)
  const submit = () => upload(new Request('https://example.org/', {
    method: 'POST', body: report,
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + pending.submissionToken },
  }), f.env, pending.taskId)
  const submitLetter = () => uploadLetter(new Request('https://example.org/', {
    method: 'POST', body: JSON.stringify(sample('codex')),
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ticket.submissionToken, 'X-Letter-Confirmed': 'true' },
  }), f.env, ticket.taskId!)
  sql.exec(`CREATE TRIGGER fail_page BEFORE DELETE ON report_intents BEGIN SELECT RAISE(ABORT,'fault'); END`)
  const calls: string[] = []
  const remove = async (id: string) => { calls.push(id) }
  assert.equal(await deleteAccount(db, 'owner', remove), 'pending')
  assert.deepEqual(calls, [])
  assert.equal(sql.prepare("SELECT count(*) n FROM reports WHERE clerk_user_id='owner' AND deleting=1").get()!.n, 2)
  assert.equal(await publicReport(db, link.shareId), null)
  assert.equal(await changeSharing(db, 'owner', second.reportId, { isPublic: true }), null)
  assert.equal(await reportHistory(db, 'owner', 'annual'), null)
  assert.equal((await submit()).status, 401)
  assert.equal((await submitLetter()).status, 401)
  await assert.rejects(createTask(drizzle(db), 'owner', 'grok'))
  assert.equal(await engage(db, demo, { userId: 'owner' }, { liked: true }), null)
  sql.exec('DROP TRIGGER fail_page')
  assert.equal(await deleteAccount(db, 'owner', remove), 'deleted')
  for (const queue of [undefined, deadQueue]) assert.deepEqual(await f.deliver(f.messages, 1, queue), ['ack'])
  assert.equal((await submit()).status, 401)
  assert.equal((await f.post(report)).status, 401)
  assert.equal((await submitLetter()).status, 401)
  assert.deepEqual(calls, ['owner'])
  assert.deepEqual(await reportOverviews(db, 'owner'), [])
})

test('concurrent retries share one lease, Cron recovers Clerk failure and expires the replay guard', async (t) => {
  const f = await sharingFixture(t)
  const { sql, db, owner } = f
  await f.save(f.task, 3)
  await f.share(true)
  const calls: string[] = []
  let duplicate: string | undefined
  const remove = async (userId: string) => {
    calls.push(userId)
    if (calls.length === 1) {
      duplicate = await deleteAccount(db, userId, remove)
      throw new Error('Clerk unavailable')
    }
  }
  const start = () => deleteAccount(db, owner, remove)
  assert.equal(await start(), 'pending')
  assert.equal(duplicate, 'pending')
  assert.deepEqual(calls, [owner])
  assert.equal(await f.guest(), null)
  assert.equal(sql.prepare('SELECT clerk_user_id FROM account_deletions').get()!.clerk_user_id, owner)
  await assert.rejects(createTask(drizzle(db), owner, 'codex'))
  assert.equal(await engage(db, demo, { userId: owner }, 'view'), null)

  sql.exec('UPDATE account_deletions SET due=0,lease=0')
  await resumeAccountDeletions(db, remove)
  assert.equal(await start(), 'deleted')
  assert.deepEqual(calls, [owner, owner])
  assert.equal(sql.prepare('SELECT clerk_user_id FROM account_deletions').get()!.clerk_user_id, null)
  await assert.rejects(createTask(drizzle(db), owner, 'codex'))
  assert.equal(await engage(db, demo, { userId: owner }, { liked: true }), null)
  sql.exec('UPDATE account_deletions SET due=0')
  await resumeAccountDeletions(db, remove)
  assert.equal(sql.prepare('SELECT 1 FROM account_deletions').get(), undefined)
  assert.deepEqual(calls, [owner, owner])
})

test('loss of final D1 acknowledgement leaves durable work after the Clerk user is gone', async (t) => {
  const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
  const calls: string[] = []
  const remove = async (id: string) => { calls.push(id) }
  sql.exec(`CREATE TRIGGER fail_finish BEFORE UPDATE ON account_deletions
    WHEN NEW.clerk_user_id IS NULL BEGIN SELECT RAISE(ABORT,'fault'); END`)
  assert.equal(await deleteAccount(db, 'owner', remove), 'pending')
  assert.deepEqual(calls, ['owner'])
  assert.equal(sql.prepare('SELECT 1 FROM reports').get(), undefined)
  assert.equal(sql.prepare('SELECT clerk_user_id FROM account_deletions').get()!.clerk_user_id, 'owner')
  sql.exec('DROP TRIGGER fail_finish; UPDATE account_deletions SET due=0,lease=0')
  await resumeAccountDeletions(db, remove)
  assert.deepEqual(calls, ['owner', 'owner'])
  assert.equal(sql.prepare('SELECT clerk_user_id FROM account_deletions').get()!.clerk_user_id, null)
})

test('the write fence and a failed revocation roll back deletion of every report together', async (t) => {
  const f = await sharingFixture(t)
  const { db, sql, owner } = f
  await f.save(f.task, 3)
  await f.share(true)
  await f.save(await f.create('claude'), 4)
  const second = await f.summary('claude')
  await changeSharing(db, owner, second.reportId, { isPublic: true })
  let calls = 0
  const run = () => deleteAccount(db, owner, async () => { calls++ })
  sql.exec('UPDATE home_control SET writes_blocked=1')
  await assert.rejects(run())
  sql.exec(`UPDATE home_control SET writes_blocked=0;
    CREATE TRIGGER fail_lock BEFORE UPDATE OF deleting ON reports WHEN NEW.agent='claude'
    BEGIN SELECT RAISE(ABORT,'fault'); END`)
  await assert.rejects(run())
  assert.equal(calls, 0)
  assert.equal(sql.prepare('SELECT 1 FROM account_deletions').get(), undefined)
  assert.ok(await f.guest())
  assert.ok(await publicReport(db, second.shareId))
})

test('Cron resumes a reader-only deletion beyond the first 1024 targets, including private reports', async (t) => {
  const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
  const owner = 'reader'
  const add = sql.prepare('INSERT INTO report_likes(target,visitor) VALUES (?,?)')
  for (let i = 0; i < 1025; i++) {
    const target = crypto.randomUUID()
    // Existing interactions use report-scoped digests with no user ID column.
    const key = await sha256(JSON.stringify([target, { userId: owner }]))
    add.run(target, key)
  }
  let calls = 0
  const remove = async (id: string) => {
    assert.equal(id, owner)
    assert.equal(sql.prepare('SELECT 1 FROM report_likes').get(), undefined)
    calls++
  }
  assert.equal(await deleteAccount(db, owner, remove), 'pending')
  assert.equal(calls, 0)
  assert.equal(sql.prepare('SELECT count(*) n FROM report_likes').get()!.n, 1)
  assert.ok(sql.prepare('SELECT cursor FROM account_deletions').get()!.cursor)
  sql.exec('UPDATE account_deletions SET due=0')
  await resumeAccountDeletions(db, remove)
  assert.equal(calls, 1)
  assert.equal(sql.prepare('SELECT sum(likes) n FROM report_engagement').get()!.n, 0)
  assert.equal(sql.prepare('SELECT count(*) n FROM reports').get()!.n, 1)
})

for (const write of ['new report', 'like']) {
  test('deletion wins immediately before the ' + write + ' batch commits', async (t) => {
    const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
    const batch = db.batch.bind(db)
    let interrupted = false
    let deletion: string | undefined
    t.mock.method(db, 'batch', async (queries: D1PreparedStatement[]) => {
      if (!interrupted) {
        interrupted = true
        deletion = await deleteAccount(db, 'owner', async () => {})
      }
      return batch(queries)
    })
    if (write === 'new report') await assert.rejects(createTask(drizzle(db), 'owner', 'claude'))
    else assert.equal(await engage(db, demo, { userId: 'owner' }, { liked: true }), null)
    assert.equal(deletion, 'deleted')
    assert.equal(sql.prepare('SELECT 1 FROM reports').get(), undefined)
    assert.equal(sql.prepare('SELECT 1 FROM report_likes').get(), undefined)
  })
}
