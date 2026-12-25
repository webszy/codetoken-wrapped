import assert from 'node:assert/strict'
import { test } from 'node:test'
import { officialShareId as demo } from '../shared/wrapped/sharing.ts'
import { expireViews } from './home/background.ts'
import { forNitro } from './home/owner-request.ts'
import { deleteReport } from './home/report-deletion.ts'
import { engage } from './home/server/services/engagement.ts'
import { engagementEndpoint } from './home/server/services/engagement-endpoint.ts'
import { changeSharing } from './home/server/services/sharing.ts'
import { sharingFixture } from './home/sharing-fixture.ts'
import { fixture } from './home/test-fixture.ts'

const visitor = { anonymous: crypto.randomUUID() }
const empty = { views: 0, likes: 0, liked: false }
const day = 86400000

test('T01–03, T09–13, T16–17: visibility, UTC days, owner exclusion, versions and deletion', async (t) => {
  const f = await sharingFixture(t)
  const { db, sql, shareId, owner } = f
  const denied = async () => {
    for (const action of ['read', 'view', { liked: true }, { liked: false }] as const) {
      assert.equal(await engage(db, shareId, visitor, action), null)
    }
  }
  await f.save(f.task, 4)
  await denied()
  await f.share(true)
  const changes = () => sql.prepare('SELECT total_changes() n').get()!.n
  const before = changes()
  assert.deepEqual(await engage(db, shareId, visitor, 'read'), { data: empty, needsView: true })
  assert.deepEqual(await engage(db, shareId, { userId: owner }, 'view'), { data: empty, needsView: false })
  assert.equal(changes(), before)
  const view = (ms: number) => engage(db, shareId, visitor, 'view', ms)
  assert.equal((await view(day - 2))?.data.views, 1)
  assert.equal((await view(day - 1))?.data.views, 1)
  assert.equal((await view(day))?.data.views, 2)
  const signed = { userId: 'guest' }
  await engage(db, shareId, signed, 'view')
  assert.equal((await engage(db, shareId, signed, 'view'))?.data.views, 3)
  const saved = await engage(db, shareId, signed, { liked: true })
  assert.deepEqual(saved?.data, { views: 3, likes: 1, liked: true })
  const other = await f.create('claude')
  await f.save(other, 3)
  const second = await f.summary('claude')
  await changeSharing(db, owner, second.reportId, { isPublic: true })
  assert.deepEqual((await engage(db, second.shareId, signed, 'read'))?.data, empty)
  const next = await f.create()
  await f.save(next, 8)
  const updated = await f.summary()
  assert.equal(updated.shareId, shareId)
  assert.equal(updated.current?.taskId, next.taskId)
  assert.deepEqual(await engage(db, shareId, signed, 'read'), saved)
  await f.share(false)
  await denied()
  const summary = await f.summary()
  assert.deepEqual([summary.views, summary.likes], [3, 1])
  await f.share(true)
  assert.deepEqual(await engage(db, shareId, signed, 'read'), saved)
  sql.prepare("UPDATE reports SET deleting=1,current_version=NULL,status='draft',is_public=0 WHERE id=?").run(f.reportId)
  await denied()
  assert.equal((await deleteReport(db, owner, f.reportId))?.status, 'deleted')
  await denied()
  for (const table of ['report_likes', 'report_views', 'report_engagement']) {
    assert.equal(sql.prepare('SELECT 1 FROM ' + table + ' WHERE target=?').get(shareId), undefined)
  }
  await f.save(await f.create(), 2)
  const fresh = await f.summary()
  assert.notEqual(fresh.shareId, shareId)
  assert.deepEqual([fresh.views, fresh.likes], [0, 0])
})

test('T04–08, T14: idempotent guest likes and concurrent writes on the standalone Demo', async (t) => {
  const { env: { WRAPPED_DB: db }, sql } = await fixture(t)
  const state = () => engage(db, demo, visitor, 'read')
  const set = (liked: boolean) => engage(db, demo, visitor, { liked })
  assert.deepEqual((await state())?.data, empty)
  await Promise.all(Array.from({ length: 12 }, () => engage(db, demo, visitor, 'view')))
  const liked = { views: 1, likes: 1, liked: true }
  for (const result of await Promise.all(Array.from({ length: 12 }, () => set(true)))) assert.deepEqual(result?.data, liked)
  assert.deepEqual((await state())?.data, liked)
  const other = { anonymous: crypto.randomUUID() }
  assert.equal((await engage(db, demo, other, 'read'))?.data.liked, false)
  assert.equal((await engage(db, demo, other, { liked: true }))?.data.likes, 2)
  await Promise.all([set(false), set(true), set(true), set(false)])
  assert.equal((await state())?.data.likes, sql.prepare('SELECT count(*) n FROM report_likes').get()?.n)
  await Promise.all([set(false), set(false), engage(db, demo, other, { liked: false })])
  assert.deepEqual((await state())?.data, { ...empty, views: 1 })
  assert.notEqual(sql.prepare('SELECT visitor FROM report_views').get()?.visitor, visitor.anonymous)
  assert.equal(sql.prepare("SELECT 1 FROM reports WHERE share_id=?").get(demo), undefined)
  assert.equal(await engage(db, '2026', visitor, 'view'), null)
})

test('scheduled expiration is bounded, preserves current keys and never reduces lifetime views', async (t) => {
  const { env: { WRAPPED_DB: db }, sql } = await fixture(t)
  const stmt = sql.prepare('INSERT INTO report_views(target,visitor,day) VALUES (?,?,0)')
  for (let i = 0; i < 501; i++) stmt.run(demo, String(i))
  await engage(db, demo, visitor, 'view', day)
  await engage(db, demo, visitor, 'view', 2 * day)
  const count = () => sql.prepare('SELECT count(*) n FROM report_views').get()?.n
  await expireViews(db, 2 * day)
  assert.equal(count(), 3)
  await expireViews(db, 2 * day)
  assert.equal(count(), 2)
  assert.equal((await engage(db, demo, visitor, 'view', 2 * day))?.data.views, 503)
})

test('T03, T15, T19: server identity, cookie bootstrap, origin, quota, previews and no-store', async (t) => {
  const f = await sharingFixture(t)
  await f.save(f.task, 4)
  await f.share(true)
  const origin = 'https://wrapped.codetoken.cloud'
  const headers = new Headers({ origin, 'content-type': 'application/json' })
  let status = 200
  let cookie = ''
  let userId = ''
  let allowed = true
  const response = new Headers()
  const helpers = {
    defineEventHandler: (fn: unknown) => fn,
    setResponseStatus: (_: unknown, n: number) => { status = n },
    setResponseHeader: (_: unknown, k: string, v: string) => response.set(k, v),
    getRouterParam: () => f.shareId,
    getRequestHeader: (_: unknown, key: string) => headers.get(key),
    getCookie: () => cookie,
    setCookie: (_: unknown, k: string, v: string, opts: Record<string, unknown>) => {
      assert.equal(k, '__Host-wrapped-visitor')
      assert.ok(opts.httpOnly && opts.secure && opts.sameSite === 'lax')
      cookie = v
    },
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  async function call(action: 'read' | 'view' | 'like', expected = 200, body = {}) {
    const handler = engagementEndpoint(action)
    status = 200
    response.delete('X-Wrapped-Record-View')
    const path = '/api/reports/public/' + f.shareId + '/' + action
    const request = forNitro(new Request(origin + path, action === 'read' ? {} : {
      method: action === 'view' ? 'POST' : 'PUT', body: JSON.stringify(body), headers,
    }))
    const limiter = { limit: () => ({ success: allowed }) }
    const result = await handler({ path, context: {
      auth: () => ({ isAuthenticated: !!userId, userId }),
      cloudflare: { request, env: { ...f.env, TASK_READ: limiter, TASK_MUTATE: limiter } },
    } } as unknown as Parameters<typeof handler>[0])
    assert.equal(status, expected)
    assert.equal(response.get('cache-control'), 'private, no-store')
    if (expected !== 200) assert.equal(result.data, null)
    return result.data
  }
  await call('view', 428)
  assert.deepEqual(await call('read'), empty)
  assert.ok(cookie)
  assert.ok(response.has('X-Wrapped-Record-View'))
  for (const [name, value] of [['user-agent', 'Twitterbot'], ['user-agent', 'facebookexternalhit'], ['sec-purpose', 'prefetch;prerender']] as const) {
    headers.set(name, value)
    assert.deepEqual(await call('read'), empty)
    assert.ok(!response.has('X-Wrapped-Record-View'))
    assert.deepEqual(await call('view'), empty)
    headers.delete(name)
  }
  userId = f.owner
  assert.deepEqual(await call('view'), empty)
  userId = ''
  headers.set('origin', 'https://example.org')
  await call('view', 403)
  headers.set('origin', origin)
  allowed = false
  await call('view', 429)
  allowed = true
  await call('like', 400, { liked: 'true' })
  await call('view', 400, { userId: 'forged' })
  assert.deepEqual(await call('view'), { ...empty, views: 1 })
  assert.deepEqual(await call('like', 200, { liked: true }), { views: 1, likes: 1, liked: true })
  userId = 'new'
  assert.deepEqual(await call('read'), { views: 1, likes: 1, liked: false })
  f.sql.exec('UPDATE home_control SET writes_blocked=1')
  await call('view', 503)
  assert.ok(await f.guest())
  f.sql.exec('UPDATE home_control SET writes_blocked=0')
  await f.share(false)
  await call('read', 404)
  await call('view', 404)
  await call('like', 404, { liked: false })
})

test('public read uses indexed lookups for the share, aggregate and both visitor keys', async (t) => {
  const f = await sharingFixture(t)
  await f.save(f.task, 2)
  await f.share(true)
  const plans: string[] = []
  const db = { prepare(query: string) {
    return { bind(...args: (string | number)[]) {
      plans.push(...f.sql.prepare('EXPLAIN QUERY PLAN ' + query).all(...args).map(row => String(row.detail)))
      return f.db.prepare(query).bind(...args)
    } }
  } } as unknown as D1Database
  await engage(db, f.shareId, visitor, 'read')
  const plan = plans.join('\n')
  for (const index of ['reports_share', 'report_engagement', 'report_views', 'report_likes']) {
    assert.ok(plans.some(line => line.startsWith('SEARCH ') && line.includes(index)), plan)
  }
  assert.ok(!plans.some(line => line.startsWith('SCAN ')), plan)
  assert.ok(f.sql.prepare('EXPLAIN QUERY PLAN SELECT rowid FROM report_views WHERE day<? ORDER BY day LIMIT 500')
    .all(5).some(row => String(row.detail).includes('view_expiry')))
})
