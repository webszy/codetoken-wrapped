import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixture } from './home/test-fixture.ts'
import { forNitro } from './home/owner-request.ts'
import { taskEndpoint } from './home/server/services/endpoint.ts'

test('Owner POST and DELETE enforce session, origin and write budget before streaming at most 1024 bytes', async (t) => {
  const f = await fixture(t)
  const origin = 'https://wrapped.codetoken.cloud'
  const id = crypto.randomUUID()
  let status = 0
  let allowed = true
  let session = true
  let source = origin
  let calls = 0
  const headers = new Map<string, string>()
  const helpers = {
    defineEventHandler: (fn: unknown) => fn,
    getRouterParam: () => id,
    setResponseHeader: (_: unknown, key: string, value: string) => headers.set(key, value),
    setResponseStatus: (_: unknown, value: number) => { status = value },
    getRequestHeader: (_: unknown, key: string) => key === 'origin' ? source : 'application/json',
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  const valid = JSON.stringify({ operation: 'create', agent: 'codex' })
  const bytes = (text: string) => new TextEncoder().encode(text)
  async function run(action: 'create' | 'deleteReport', chunks: Uint8Array[], expected: number, length?: string, outdated = false) {
    let reads = 0
    let cancelled = false
    status = 200
    headers.clear()
    const request = new Request(origin + '/api/' + (action === 'create' ? 'report-tasks' : 'reports/' + id), {
      method: action === 'create' ? 'POST' : 'DELETE',
      headers: length === undefined ? {} : { 'Content-Length': length },
      body: new ReadableStream({
        pull(controller) {
          const chunk = chunks[reads++]
          if (chunk) controller.enqueue(chunk)
          else controller.close()
        },
        cancel() { cancelled = true },
      }, { highWaterMark: 0 }),
      duplex: 'half',
    } as RequestInit)
    const shell = forNitro(request)
    assert.equal((await shell.arrayBuffer()).byteLength, 0)
    assert.equal(request.bodyUsed, false)
    const handler = taskEndpoint(action)
    const event = { path: new URL(request.url).pathname, context: {
      auth: () => ({ isAuthenticated: session, userId: 'boundary' }),
      cloudflare: { request: shell, env: { ...f.env, TASK_MUTATE: {
        limit() { assert.equal(reads, 0); calls++; return { success: allowed } },
      } } },
    } } as unknown as Parameters<typeof handler>[0]
    const result = await handler(event)
    assert.equal(status, expected)
    assert.equal(headers.get('Cache-Control'), 'private, no-store')
    if (status === 429) assert.equal(headers.get('Retry-After'), 60)
    if (outdated) {
      assert.deepEqual(result, { success: false, data: null, code: 'INVALID_REQUEST' })
      assert.equal(headers.get('X-Wrapped-Recovery'), 'CLIENT_UPDATE_REQUIRED')
    }
    else assert.equal(headers.has('X-Wrapped-Recovery'), false)
    return { reads, cancelled }
  }
  session = false
  assert.equal((await run('create', [bytes(valid)], 401)).reads, 0)
  session = true
  source = 'https://other.example'
  assert.equal((await run('create', [bytes(valid)], 403)).reads, 0)
  source = origin
  assert.equal(calls, 0)
  for (const action of ['create', 'deleteReport'] as const) {
    allowed = false
    assert.equal((await run(action, [bytes('bad')], 429)).reads, 0)
    allowed = true
    assert.equal((await run(action, [bytes(valid)], 413, '1025')).reads, 0)
    assert.equal((await run(action, [bytes(valid)], 400, 'NaN')).reads, 0)
    for (const length of [undefined, '1']) {
      const chunks = [bytes(' '.repeat(1022)), bytes('年'), bytes('unread')]
      assert.deepEqual(await run(action, chunks, 413, length), { reads: 2, cancelled: true })
    }
    await run(action, [new Uint8Array([255])], 400)
    await run(action, [bytes('{')], 400)
    await run(action, [bytes('{"__proto__":{}}')], 400)
  }
  await run('create', [bytes('{"agent":"codex"}')], 400, undefined, true)
  await run('create', [bytes('{"agent":"all"}')], 400)
  await run('create', [bytes('{"agent":"codex","extra":true}')], 400)
  assert.equal(f.sql.prepare("SELECT count(*) n FROM reports WHERE clerk_user_id='boundary'").get()!.n, 0)
  await run('create', [bytes(valid.padEnd(1024))], 201)
})

test('every owner mutation rejects bad headers before quota, and quota or stream overflow before JSON and D1', async (t) => {
  const origin = 'https://wrapped.codetoken.cloud'
  const events: string[] = []
  const helpers = {
    defineEventHandler: (fn: unknown) => fn,
    getRouterParam: () => crypto.randomUUID(),
    setResponseHeader: () => {},
    setResponseStatus: (_: unknown, status: number) => events.push(String(status)),
    getRequestHeader: (_: unknown, key: string) => key === 'origin' ? origin : 'application/json',
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  const parse = JSON.parse
  t.mock.method(JSON, 'parse', (text: string, reviver?: Parameters<typeof parse>[1]) => {
    if (text.includes('boundary-marker')) events.push('parse')
    return parse(text, reviver)
  })
  const forbidden = () => { events.push('database'); throw new Error() }
  for (const action of ['create', 'reissue', 'cancel', 'createLetter', 'renewLetter', 'replaceLetter', 'deleteReport'] as const) {
    const handler = taskEndpoint(action)
    async function run(length: string | undefined, allowed: boolean, code: string, expected: string[]) {
      events.length = 0
      let pulls = 0
      const request = new Request(origin + '/api/' + action, {
        method: action === 'deleteReport' ? 'DELETE' : 'POST',
        headers: length === undefined ? {} : { 'Content-Length': length },
        body: new ReadableStream({
          pull(controller) {
            events.push('pull')
            pulls++
            if (pulls > 3) return controller.close()
            controller.enqueue(new TextEncoder().encode(pulls === 1 ? '"boundary-marker"'.padEnd(1024) : ' '))
          },
          cancel() { events.push('cancel') },
        }, { highWaterMark: 0 }),
        duplex: 'half',
      } as RequestInit)
      const event = { path: '/api/' + action, context: {
        auth: () => { events.push('auth'); return { isAuthenticated: true, userId: 'owner' } },
        cloudflare: { request: forNitro(request), env: {
          WRAPPED_DB: { prepare: forbidden, batch: forbidden },
          TASK_MUTATE: { limit({ key }: { key: string }) { events.push(key); return { success: allowed } } },
        } },
      } } as unknown as Parameters<typeof handler>[0]
      assert.deepEqual(await handler(event), { success: false, data: null, code })
      assert.deepEqual(events, ['auth', ...expected], action)
    }
    await run('invalid', false, 'INVALID_REQUEST', ['400'])
    await run('1025', false, 'REQUEST_TOO_LARGE', ['413'])
    await run(undefined, false, 'RATE_LIMITED', ['owner', '429'])
    for (const length of [undefined, '1', '1024']) {
      await run(length, true, 'REQUEST_TOO_LARGE', ['owner', 'pull', 'pull', 'cancel', '413'])
    }
  }
})
