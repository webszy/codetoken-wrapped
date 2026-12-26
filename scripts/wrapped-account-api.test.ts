import assert from 'node:assert/strict'
import { test } from 'node:test'
import { taskEndpoint } from './home/server/services/endpoint.ts'
import { forNitro } from './home/owner-request.ts'
import { clerkAccount } from './home/clerk-account.ts'
import { scheduled } from './home/background.ts'
import { fixture } from './home/test-fixture.ts'

const origin = 'https://wrapped.codetoken.cloud'
const userId = 'user_synthetic'
const sessionId = 'sess_synthetic'
const secret = 'sk_live_synthetic_local_only'
const active = { id: sessionId, user_id: userId, status: 'active' }
const absent = () => Response.json({ errors: [{ code: 'resource_not_found' }] }, { status: 404 })
const empty = () => Response.json({ data: [], total_count: 0 })
const confirmation = { confirmation: 'DELETE' }

test('DELETE /api/account requires the current owner, fresh factors, exact JSON and live Clerk session before any mutation', async (t) => {
  const f = await fixture(t)
  const auth = {
    isAuthenticated: true, userId, sessionId, actor: null as object | null,
    getToken: () => 'synthetic', sessionClaims: { exp: Date.now() / 1000 + 60 },
    has: ({ reverification }: { reverification: string }) => fresh && reverification === 'strict_mfa',
  }
  let fresh = true
  let allowed = true
  let status = 200
  let path = '/api/account'
  const headers = new Headers({ 'origin': origin, 'authorization': 'Bearer synthetic', 'content-type': 'application/json' })
  const response = new Headers()
  const helpers = {
    defineEventHandler: (fn: unknown) => fn,
    getRouterParam: () => undefined,
    setResponseHeader: (_: unknown, name: string, value: string) => response.set(name, value),
    getRequestHeader: (_: unknown, name: string) => headers.get(name),
    setResponseStatus: (_: unknown, code: number) => { status = code },
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  const env = { ...f.env, NUXT_CLERK_SECRET_KEY: secret, TASK_MUTATE: { limit: () => ({ success: allowed }) } }
  const handler = taskEndpoint('deleteAccount')
  const calls: string[] = []
  let remote = () => Response.json(active)
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (new Headers(init.headers).get('authorization') !== 'Bearer ' + secret || init.redirect !== 'manual') throw new Error()
    const { origin: host, pathname } = new URL(url)
    assert.equal(host, 'https://api.clerk.com')
    calls.push(init.method + ' ' + pathname)
    return remote()
  })
  const send = async (expected: number, body: unknown = confirmation, code?: string) => {
    status = 200
    const request = forNitro(new Request(origin + path, { method: 'DELETE', body: JSON.stringify(body), headers }))
    const event = { path, context: {
      auth: ({ acceptsToken }: { acceptsToken: string }) => acceptsToken === 'session_token' && auth,
      cloudflare: { env, request },
    } } as unknown as Parameters<typeof handler>[0]
    const result = await handler(event)
    assert.equal(status, expected)
    assert.equal(response.get('Cache-Control'), 'private, no-store')
    assert.equal(response.get('Referrer-Policy'), 'no-referrer')
    if (code) assert.deepEqual(result, { success: false, code, data: null })
    return result
  }
  auth.isAuthenticated = false
  await send(401)
  auth.isAuthenticated = true
  auth.actor = { sub: 'user_support' }
  await send(401)
  auth.actor = null
  headers.delete('authorization')
  await send(401)
  headers.set('authorization', 'Bearer other')
  await send(401)
  headers.set('authorization', 'Bearer synthetic')
  headers.set('origin', 'https://other.example')
  await send(403)
  headers.set('origin', origin)
  headers.set('content-type', 'text/plain')
  await send(415)
  headers.set('content-type', 'application/json')
  allowed = false
  await send(429)
  allowed = true
  path += '?userId=other'
  await send(400)
  path = '/api/account'
  for (const invalid of [{}, null, [], { confirmation: 'delete' }, { confirmation: 'DELETE ' },
    { ...confirmation, userId: 'other' }, { ...confirmation, clerkUserId: userId }, { ...confirmation, extra: true }]) {
    await send(400, invalid, 'INVALID_REQUEST')
  }
  await send(413, 'x'.repeat(1025))
  fresh = false
  await send(403, confirmation, 'REVERIFICATION_REQUIRED')
  fresh = true
  auth.sessionClaims.exp = 1
  await send(401)
  auth.sessionClaims.exp = Date.now() / 1000 + 60
  assert.deepEqual(calls, [])
  for (const invalid of [{ ...active, user_id: 'user_other' }, { ...active, status: 'revoked' },
    { ...active, id: 'sess_other' }, { ...active, actor: { sub: 'user_other' } }]) {
    remote = () => Response.json(invalid)
    await send(401)
  }
  remote = absent
  await send(401)
  remote = () => Response.json({}, { status: 503 })
  await send(503, confirmation, 'SERVICE_UNAVAILABLE')
  assert.equal(f.sql.prepare('SELECT 1 FROM account_deletions').get(), undefined)
  assert.ok(calls.every(call => call === 'GET /v1/sessions/' + sessionId))

  // Lost deletion response leaves a durable job, never a success message.
  calls.length = 0
  remote = () => {
    if (calls.length === 1) return Response.json(active)
    throw new Error('sensitive response must not reach the client')
  }
  await send(503, confirmation, 'DELETION_PENDING')
  assert.deepEqual(calls, ['GET /v1/sessions/' + sessionId, 'DELETE /v1/users/' + userId])
  assert.equal(f.sql.prepare('SELECT clerk_user_id FROM account_deletions').get()!.clerk_user_id, userId)
  f.sql.exec('UPDATE account_deletions SET due=0')
  remote = () => calls.length === 3 ? absent() : empty()
  await scheduled({} as ScheduledController, env)
  assert.deepEqual(calls.slice(2), ['DELETE /v1/users/' + userId, 'GET /v1/sessions'])
  assert.equal(f.sql.prepare('SELECT clerk_user_id FROM account_deletions').get()!.clerk_user_id, null)
  assert.equal(f.sql.prepare('SELECT clerk_user_id FROM reports').get()!.clerk_user_id, 'owner')

  auth.userId = 'user_new'
  const ok = [Response.json({ ...active, user_id: auth.userId }), Response.json({ id: auth.userId, deleted: true }), empty()]
  remote = () => ok.shift()!
  assert.deepEqual(await send(200), { success: true, data: { status: 'deleted' } })
  assert.equal(ok.length, 0)
})

test('Clerk deletion checks user identity, handles only explicit absence, and confirms no sessions remain', async (t) => {
  const client = clerkAccount({ CLERK_SECRET_KEY: secret })
  const calls: string[] = []
  let replies: Response[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url)
    calls.push(init.method + ' ' + path.pathname)
    if (path.pathname === '/v1/sessions') {
      assert.equal(path.searchParams.get('user_id'), userId)
      assert.equal(path.searchParams.get('status'), 'active')
    }
    return replies.shift()!
  })
  const deleted = () => Response.json({ id: userId, object: 'user', deleted: true })
  const sessions = (user_id: string) => Response.json({ data: [{ ...active, user_id }], total_count: 1 })
  for (const failure of [
    [Response.json({}, { status: 404 })], [Response.json({ errors: [{ code: 'resource_not_found' }] }, { status: 403 })],
    [Response.json({ id: userId, deleted: false })], [Response.json({ id: 'user_other', deleted: true })],
    [deleted(), sessions('user_other')], [deleted(), Response.json({ total_count: 1, data: [] })],
    [deleted(), absent()], [deleted(), Response.json({}, { status: 429 })],
  ]) {
    replies = failure
    await assert.rejects(client.remove(userId))
    assert.equal(replies.length, 0)
  }
  assert.ok(!calls.some(path => path.startsWith('POST')))
  calls.length = 0
  replies = [deleted(), sessions(userId), Response.json({ status: 'revoked' }), empty()]
  await client.remove(userId)
  assert.deepEqual(calls, ['DELETE /v1/users/' + userId, 'GET /v1/sessions',
    'POST /v1/sessions/' + sessionId + '/revoke', 'GET /v1/sessions'])
  replies = [absent(), empty()]
  await client.remove(userId)
  assert.equal(replies.length, 0)
})
