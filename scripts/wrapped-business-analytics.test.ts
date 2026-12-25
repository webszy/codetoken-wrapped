import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drizzle } from 'drizzle-orm/d1'
import { referralHeaders, rememberVisit, visitChannel } from '../app/utils/report/distribution.ts'
import { officialShareId as demo } from '../shared/wrapped/sharing.ts'
import { expireViews } from './home/background.ts'
import { forNitro } from './home/owner-request.ts'
import { deadQueue } from './home/recovery.ts'
import { deleteReport } from './home/report-deletion.ts'
import { taskEndpoint } from './home/server/services/endpoint.ts'
import { engage } from './home/server/services/engagement.ts'
import { attributeTask } from './home/server/services/referral.ts'
import { createTask } from './home/server/services/report-tasks.ts'
import { readStats } from './home/server/services/stats.ts'
import { sharingFixture } from './home/sharing-fixture.ts'
import { synthetic } from './home/synthetic.ts'
import { fixture } from './home/test-fixture.ts'

const guest = { anonymous: crypto.randomUUID() }
const day = 86400000

test('T01–03, T06–07: distinct owners, versions, confirmed outcomes and pending work', async (t) => {
  const f = await sharingFixture(t)
  const stats = () => readStats(f.db, 'all')
  const empty = await stats()
  assert.equal(empty.current.shareRate, null)
  assert.equal(empty.period.successRate, null)
  assert.equal(empty.current.known, 2)
  assert.equal(empty.current.waiting, 2)
  await f.save(f.task, 2)
  assert.equal((await stats()).current.reports, 1)
  await f.save(await f.create(), 3)
  const regenerated = await stats()
  assert.equal(regenerated.current.reports, 1)
  assert.equal(regenerated.current.versions, 2)
  assert.equal(regenerated.period.regenerated, 1)
  await f.save(await f.create('claude'), 3)
  const failed = await f.create()
  const deliveries: string[] = []
  f.queue.send = async (value) => { deliveries.push(value) }
  await f.save(failed, 2, false)
  assert.equal((await stats()).current.queued, 1)
  f.sql.prepare("UPDATE report_tasks SET status='processing' WHERE id=?").run(failed.taskId)
  assert.equal((await stats()).period.successRate, 1)
  assert.equal((await stats()).current.processing, 1)
  await f.deliver(deliveries, 4, deadQueue)
  await f.deliver(deliveries, 5, deadQueue)
  const s = await stats()
  assert.deepEqual([s.current.users, s.current.reports, s.current.perUser, s.period.reports], [1, 2, 2, 2])
  assert.deepEqual([s.period.uploaded, s.period.ready, s.period.failed, s.period.successRate], [4, 3, 1, 0.75])
  assert.deepEqual(s.agents.map(a => [a.users, a.generated]), [[1, 2], [1, 1], [0, 0], [0, 0], [0, 0]])
  assert.equal(s.daily.at(-1)?.business?.agents.codex, 2)
  for (const value of [f.owner, f.reportId, f.shareId, f.task.taskId, 'report_json', 'token_hash', 'retrospective']) {
    assert.ok(!JSON.stringify(s).includes(value))
  }
})

test('T04–05: retrying admission and replaying delivery cannot inflate uploads or saves', async (t) => {
  const f = await fixture(t)
  const input = JSON.stringify(synthetic(1, 2, false, 3))
  for (let i = 0; i < 2; i++) assert.equal((await f.post(input)).status, 202)
  assert.equal(f.messages.length, 1)
  for (const attempt of [1, 2]) assert.deepEqual(await f.deliver(f.messages, attempt), ['ack'])
  const s = await readStats(f.env.WRAPPED_DB, 'all')
  assert.deepEqual([s.period.created, s.period.uploaded, s.period.ready, s.current.versions], [1, 1, 1, 1])
})

test('T08–13: current shares, independent demo, real transitions and retirement', async (t) => {
  const f = await sharingFixture(t)
  const { db, shareId, owner } = f
  const stats = () => readStats(db, '7d')
  await f.save(f.task, 2)
  await f.share(true)
  assert.equal((await stats()).current.shareRate, 1)
  for (const target of [demo, shareId]) {
    await engage(db, target, guest, 'view', Date.now(), 'github')
    await engage(db, target, guest, 'view', Date.now(), 'reddit')
    for (const liked of [true, true, false, false, true]) await engage(db, target, guest, { liked })
  }
  await engage(db, demo, { userId: owner }, 'view')
  await f.share(false)
  const paused = await stats()
  assert.deepEqual([paused.current.published, paused.current.averageViews, paused.sources.length], [0, null, 0])
  assert.equal(await engage(db, shareId, guest, 'view'), null)
  for (const flag of [true, false, true, true]) await f.share(flag)
  await f.save(await f.create(), 3)
  const s = await stats()
  assert.equal(s.current.published, 1)
  assert.equal(s.current.averageViews, 1)
  assert.equal(s.current.reach, 1)
  assert.deepEqual([s.normal.views, s.normal.likes, s.normal.added, s.normal.removed], [1, 1, 2, 1])
  assert.deepEqual([s.official.views, s.official.likes, s.official.gainedViews], [2, 1, 2])
  assert.equal(s.normal.channels.find(c => c.channel === 'github')?.views, 1)
  assert.equal(s.sources[0]?.daily.at(-1), 1)
  assert.ok(s.sources[0]?.enabled)
  await deleteReport(db, owner, f.reportId)
  const deleted = await stats()
  assert.deepEqual([deleted.current.reports, deleted.period.deleted, deleted.normal.views, deleted.official.views], [0, 1, 0, 2])
  assert.equal(f.sql.prepare('SELECT 1 FROM distribution_daily WHERE target=?').get(shareId), undefined)
})

test('T14: campaign allowlist, host boundaries and a non-sliding tab window', (t) => {
  const channel = (source: string, referrer = '') => visitChannel(new URL('https://example.org/?utm_source=' + source), referrer)
  for (const key of ['x', 'youtube', 'github', 'reddit', 'discord', 'linkedin', 'producthunt']) assert.equal(channel(key), key)
  assert.equal(channel('twitter', 'https://github.com/secret'), 'x')
  assert.equal(channel(''), 'direct_or_unknown')
  assert.equal(channel('invalid&other=secret', 'https://www.bing.com/?query=secret'), 'search')
  assert.equal(channel('', 'https://github.com.example.com/'), 'other')
  assert.equal(channel('x&utm_source=youtube'), 'direct_or_unknown')
  const storage = new Map()
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: storage.get.bind(storage), setItem: storage.set.bind(storage), removeItem: storage.delete.bind(storage),
  } })
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'sessionStorage', prior)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
  rememberVisit(demo, 0)
  rememberVisit(crypto.randomUUID(), 1000)
  assert.deepEqual(referralHeaders(1799999), { 'X-Wrapped-Referral': demo })
  assert.deepEqual(referralHeaders(1800000), {})
})

test('T15: server verifies public scope, account, guest cookie, task ownership and time across UTC midnight', async (t) => {
  const f = await sharingFixture(t)
  const { db, shareId, sql } = f
  await f.save(f.task, 3)
  await f.share(true)
  const now = Math.floor(Date.now() / day) * day + 1000
  sql.prepare('UPDATE report_engagement SET share_changed_at=? WHERE target=?').run((now - 60000) / 1000, shareId)
  await engage(db, shareId, guest, 'view', now - 2000)
  const owner = 'other'
  const task = await createTask(drizzle(db), owner, 'codex', new Date(now))
  const stats = () => readStats(db, 'all')
  const link = (source: string, cookie = guest.anonymous) => attributeTask(db, source, task.taskId, owner, cookie)
  await link('untrusted')
  await link(shareId, crypto.randomUUID())
  await attributeTask(db, shareId, task.taskId, 'wrong-owner', guest.anonymous)
  await attributeTask(db, shareId, f.task.taskId, f.owner, guest.anonymous)
  assert.equal((await stats()).normal.tasks, 0)
  await link(shareId)
  await link(shareId)
  assert.equal((await stats()).normal.tasks, 1)
  assert.equal((await stats()).normal.reports, 0)
  sql.prepare('UPDATE report_tasks SET expires_at=unixepoch()+1800 WHERE id=?').run(task.taskId)
  await f.save(task, 2)
  assert.equal((await stats()).normal.reports, 1)
  assert.equal((await stats()).sources[0]?.successes, 1)
  const next = await createTask(drizzle(db), owner, 'claude', new Date(now))
  await f.share(false)
  await attributeTask(db, shareId, next.taskId, owner, guest.anonymous)
  assert.equal((await stats()).normal.tasks, 1)
  await engage(db, demo, { userId: owner }, 'view', now - 1800000)
  await attributeTask(db, demo, next.taskId, owner)
  assert.equal((await stats()).official.tasks, 0)
  await engage(db, demo, { userId: owner }, 'view', now)
  await attributeTask(db, demo, next.taskId, owner)
  assert.equal((await stats()).official.tasks, 1)
  await deleteReport(db, f.owner, f.reportId)
  assert.equal((await stats()).normal.tasks, 0)
  await deleteReport(db, owner, next.reportId)
  assert.equal((await stats()).official.tasks, 0)
})

test('T16–18: aggregate and prune roll back together, no fabricated history', async (t) => {
  const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
  const now = Date.now()
  const snapshot = () => readStats(db, '7d', 0, now)
  sql.exec('UPDATE analytics_coverage SET started_at=started_at-3*86400')
  sql.exec("INSERT INTO report_views(target,visitor,day) VALUES('WalterAIBuilder','old',unixepoch()/86400-5)")
  await engage(db, demo, guest, 'view', now - 2 * day, 'x')
  const before = await snapshot()
  assert.equal(before.daily[0]?.demo, null)
  assert.equal(before.daily[0]?.deleted, null)
  assert.equal(before.daily.at(-3)?.demo?.views, 1)
  assert.equal(before.official.views, 2)
  assert.equal(before.official.gainedViews, 1)
  sql.exec("CREATE TRIGGER interrupt BEFORE DELETE ON report_views BEGIN SELECT RAISE(ABORT,'interrupted'); END")
  await assert.rejects(expireViews(db, now), /interrupted/)
  assert.equal(sql.prepare('SELECT count(*) n FROM report_views').get()?.n, 2)
  sql.exec('DROP TRIGGER interrupt')
  await expireViews(db, now)
  await expireViews(db, now)
  assert.equal(sql.prepare('SELECT count(*) n FROM report_views').get()?.n, 0)
  assert.deepEqual(await snapshot(), before)
})

test('T19–21: operator guard, cache headers, invalid ranges, failure isolation', async (t) => {
  const f = await sharingFixture(t)
  let status = 200
  const response = new Headers()
  const helpers = {
    defineEventHandler: (fn: unknown) => fn,
    setResponseStatus: (_: unknown, value: number) => { status = value },
    setResponseHeader: (_: unknown, name: string, value: string) => response.set(name, value),
    getQuery: (event: { query: unknown }) => event.query,
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const k of Object.keys(helpers)) Reflect.deleteProperty(globalThis, k) })
  const middleware = (await import('./home/server/operator.ts')).default
  const api = (await import('./home/server/api/admin/stats.get.ts')).default
  async function request(path: string, userId: string, ids?: string, query = {}, allowed = true) {
    status = 200
    response.delete('Cache-Control')
    const event = { path, query, context: {
      auth: () => ({ isAuthenticated: !!userId, userId }),
      cloudflare: { env: { ADMIN_USER_IDS: ids, WRAPPED_DB: f.db, TASK_READ: { limit: () => ({ success: allowed }) } } },
    } }
    const rejected = await middleware(event)
    if (!rejected && path.startsWith('/api')) await api(event)
    assert.equal(response.get('Cache-Control'), 'private, no-store')
    return status
  }
  for (const path of ['/admin/stats', '/api/admin/stats']) {
    assert.equal(await request(path, ''), 401)
    assert.equal(await request(path, 'admin'), 403)
    assert.equal(await request(path, 'admin', 'admin2'), 403)
    assert.equal(await request(path, 'admin', 'one, admin'), 200)
  }
  const get = (query = {}, allowed = true) => request('/api/admin/stats', 'admin', 'admin', query, allowed)
  assert.equal(await get({ range: '100y' }), 400)
  assert.equal(await get({ after: '-1' }), 400)
  assert.equal(await get({}, false), 429)
  f.sql.exec('DELETE FROM analytics_coverage')
  assert.equal(await get(), 503)
  await f.save(f.task, 3)
  assert.equal((await f.summary()).current?.taskId, f.task.taskId)
})

test('T22: bounded public page and indexed date, task and target lookups', async (t) => {
  const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
  const plans: string[] = []
  const inspect = {
    batch: db.batch,
    prepare(query: string) {
      return {
        bind(...args: (string | number)[]) {
          const plan = sql.prepare('EXPLAIN QUERY PLAN ' + query).all(...args)
          plans.push(plan.map(r => r.detail).join('\n'))
          return db.prepare(query).bind(...args)
        },
      }
    },
  }
  const result = await readStats(inspect as D1Database, 'all')
  assert.ok(result.daily.length <= 366)
  assert.equal(plans.length, 9)
  for (const index of ['tasks_report_created', 'tasks_created', 'tasks_outcome', 'submissions_received',
    'distribution_days', 'view_expiry', 'reports_public', 'referrals_target', 'sharing_changes']) {
    assert.ok(plans.some(plan => plan.includes(index)), index)
  }
})

test('T15, T21: delayed attribution can fail without rejecting a new task or tagging a reused one', async (t) => {
  const { sql, env, limiter } = await fixture(t)
  const origin = 'https://wrapped.codetoken.cloud'
  const path = '/api/report-tasks'
  const userId = 'referred-user'
  const jobs: Promise<unknown>[] = []
  const headers = new Headers({ 'origin': origin, 'content-type': 'application/json', 'x-wrapped-referral': demo })
  const bindings = { ...env, TASK_MUTATE: limiter }
  const helpers = {
    defineEventHandler: (fn: unknown) => fn,
    setResponseStatus: () => {},
    setResponseHeader: () => {},
    getRouterParam: () => '',
    getRequestHeader: (_: unknown, name: string) => headers.get(name),
    getCookie: () => guest.anonymous,
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  const create = (agent: string) => taskEndpoint('create')({
    path, waitUntil: (job: Promise<unknown>) => jobs.push(job),
    context: {
      auth: () => ({ isAuthenticated: true, userId }),
      cloudflare: { env: bindings, request: forNitro(new Request(origin + path, {
        method: 'POST', headers, body: JSON.stringify({ operation: 'create', agent }),
      })) },
    },
  })
  await engage(env.WRAPPED_DB, demo, guest, 'view')
  assert.equal((await create('codex')).success, true)
  await Promise.all(jobs)
  assert.equal((await readStats(env.WRAPPED_DB, 'today')).official.tasks, 1)
  assert.equal((await create('codex')).data.reused, true)
  assert.equal(jobs.length, 1)
  sql.exec("CREATE TRIGGER fail_referral BEFORE INSERT ON report_referrals BEGIN SELECT RAISE(ABORT,'unavailable'); END")
  assert.equal((await create('claude')).success, true)
  await Promise.all(jobs)
  assert.equal(jobs.length, 2)
  headers.set('x-wrapped-referral', 'invalid')
  assert.equal((await create('grok')).success, true)
  await Promise.all(jobs)
  const s = await readStats(env.WRAPPED_DB, 'today')
  assert.deepEqual([s.official.tasks, s.period.created], [1, 3])
})
