// Run after pnpm build. Use the built Nitro app, Worker, D1, queue, assets and
// Clerk SDK. Miniflare intercepts *all* outbound requests, including JWKS.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { synthetic } from './synthetic.ts'
import { sample } from './synthetic-letters.ts'

const { Miniflare } = createRequire(import.meta.resolve('wrangler'))('miniflare')
const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'))
const origin = 'https://wrapped.codetoken.cloud'
const domain = 'clerk.example.test'
const secret = 'sk_live_' + randomUUID()
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: randomUUID(), alg: 'RS256', use: 'sig' }
const owner = 'user_' + randomUUID()
const primary = 'sess_' + randomUUID()
const secondary = 'sess_' + randomUUID()
const sessions = new Map([[primary, owner], [secondary, owner]])
let deleted = false
let attempts = 0
let checks = 0
let refused = 0

function token(userId, sid, age = 0) {
  const iat = Math.floor(Date.now() / 1000)
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const header = encode({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' })
  const claims = encode({ iss: 'https://' + domain, azp: origin, sub: userId, sid, fva: [age, -1], v: 2,
    iat, nbf: iat - 1, exp: iat + 60, sts: 'active', jti: randomUUID() })
  const message = header + '.' + claims
  return message + '.' + sign('RSA-SHA256', Buffer.from(message), privateKey).toString('base64url')
}

async function localClerk(request) {
  const { origin: destination, pathname, searchParams } = new URL(request.url)
  const missing = () => Response.json({ errors: [{ code: 'resource_not_found' }] }, { status: 404 })
  if (destination === 'https://api.clerk.com' && request.headers.get('authorization') === 'Bearer ' + secret) {
    if (request.method === 'GET' && pathname === '/v1/jwks') return Response.json({ keys: [jwk] })
    if (request.method === 'GET' && pathname.startsWith('/v1/sessions/')) {
      const id = pathname.split('/').at(-1)
      if (!sessions.has(id)) return missing()
      checks++
      return Response.json({ id, user_id: sessions.get(id), status: 'active' })
    }
    if (request.method === 'DELETE' && pathname === '/v1/users/' + owner) {
      if (deleted) return missing()
      if (++attempts === 1) return Response.json({}, { status: 503 })
      deleted = true
      sessions.delete(primary)
      // Simulate another device whose session still needs explicit revocation.
      return Response.json({ id: owner, object: 'user', deleted: true })
    }
    if (request.method === 'GET' && pathname === '/v1/sessions' && searchParams.get('user_id') === owner
      && searchParams.get('status') === 'active' && searchParams.get('paginated') === 'true' && searchParams.has('limit')) {
      const data = [...sessions.keys()].map(id => ({ id, user_id: sessions.get(id), status: 'active' }))
      return Response.json({ data, total_count: data.length })
    }
    if (request.method === 'POST' && pathname === '/v1/sessions/' + secondary + '/revoke' && deleted) {
      sessions.delete(secondary)
      return Response.json({ id: secondary, user_id: owner, status: 'revoked' })
    }
  }
  refused++
  return new Response(null, { status: 403 })
}

async function worker(temp) {
  execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy',
    '--dry-run', '--config', 'wrangler.jsonc', '--outdir', temp], {
    env: { PATH: process.env.PATH, HOME: temp, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
    stdio: 'ignore',
  })
  const wasm = (await readdir(temp)).filter(file => file.endsWith('.wasm'))
  assert.equal(wasm.length, 1)
  const queue = config.queues.producers[0].queue
  return new Miniflare({
    cf: false, modulesRoot: temp,
    modules: [{ type: 'ESModule', path: join(temp, 'worker.js') }, { type: 'CompiledWasm', path: join(temp, wasm[0]) }],
    compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags,
    bindings: {
      NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from(domain + '$').toString('base64url'),
      NUXT_CLERK_SECRET_KEY: secret,
    },
    assets: { binding: 'ASSETS', directory: resolve(config.assets.directory), routerConfig: { has_user_worker: true } },
    d1Databases: ['WRAPPED_DB'],
    ratelimits: Object.fromEntries(config.ratelimits.map(({ name, ...value }) => [name, value])),
    queueProducers: { REPORT_QUEUE: queue }, queueConsumers: { [queue]: { maxBatchSize: 1, maxBatchTimeout: 0 } },
    outboundService: localClerk,
  })
}

async function verify(mf) {
  const db = await mf.getD1Database('WRAPPED_DB')
  const journal = JSON.parse(await readFile('scripts/home/drizzle/meta/_journal.json', 'utf8'))
  for (const { tag } of journal.entries) {
    const sql = await readFile('scripts/home/drizzle/' + tag + '.sql', 'utf8')
    await db.batch(sql.split('--> statement-breakpoint').map(s => db.prepare(s.trim())))
  }

  async function request(path, status, authorization, body, method = body ? 'POST' : 'GET', extra = {}) {
    // dispatchFetch injects a simulated request directly into this local isolate.
    const res = await mf.dispatchFetch(origin + path, {
      method, redirect: 'manual', headers: { origin, 'content-type': 'application/json',
        ...(authorization && { authorization: 'Bearer ' + authorization }), ...extra },
      body: body ? JSON.stringify(body) : undefined,
    })
    assert.equal(res.status, status, method + ' ' + path + ' returned ' + res.status)
    assert.match(res.headers.get('cache-control') ?? '', /private, no-store/)
    return res
  }
  const auth = token(owner, primary)
  const other = token(owner, secondary)
  const confirm = { confirmation: 'DELETE' }
  const erase = (status, jwt, body = confirm) => request('/api/account', status, jwt, body, 'DELETE')
  await erase(401)
  await erase(401, 'invalid')
  await erase(400, auth, { ...confirm, userId: 'user_unrelated' })
  await erase(400, auth, { confirmation: 'delete' })
  const stale = await erase(403, token(owner, primary, 60))
  assert.equal((await stale.json()).code, 'REVERIFICATION_REQUIRED')
  assert.equal(deleted, false)

  const create = { operation: 'create', agent: 'codex' }
  const tasks = '/api/report-tasks'
  const overview = '/api/reports/overview'
  const { data: task } = await (await request(tasks, 201, auth, create)).json()
  const payload = { report: synthetic(1, 2, false, 4), letter: sample('codex') }
  const upload = status => request(tasks + '/' + task.taskId + '/submit', status,
    task.submissionToken, payload, 'POST', { 'X-Letter-Confirmed': 'true' })
  await upload(202)
  for (let i = 0; i < 100; i++) {
    if (await db.prepare("SELECT 1 FROM report_tasks WHERE status='ready'").first()) break
    await wait(100)
  }
  const { data } = await (await request(overview, 200, other)).json()
  assert.ok(data.current)
  const sharing = '/api/reports/' + task.reportId + '/sharing'
  const { data: link } = await (await request(sharing, 200, auth, { isPublic: true })).json()
  const path = '/report/' + link.shareId
  const api = '/api/reports/public/' + link.shareId
  assert.ok((await (await request(api, 200)).json()).data.report)
  const html = await (await request(path, 200)).text()
  assert.ok(html.includes('observed tokens') && html.includes('property="og:image"'))
  const image = html.match(/\/api\/reports\/public\/[\da-f-]+\/og\.png\?v=[\da-f]+/)?.[0]
  assert.ok(image?.startsWith(api + '/og.png?v='))
  const png = Buffer.from(await (await request(image, 200)).arrayBuffer())
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630])

  await erase(401, token(owner, 'sess_missing'))
  const interrupted = await erase(503, auth)
  assert.equal((await interrupted.json()).code, 'DELETION_PENDING')
  assert.ok(!deleted && attempts === 1)
  await request(tasks, 401, other, create)
  await request(api, 404)
  await request(image, 404)
  await upload(401)
  const result = await erase(200, auth)
  assert.deepEqual(await result.json(), { success: true, data: { status: 'deleted' } })
  assert.ok(deleted && attempts === 2 && checks === 2 && sessions.size === 0)
  for (const name of ['reports', 'report_tasks', 'report_submissions', 'report_intents', 'letter_tasks', 'report_letters', 'report_engagement']) {
    assert.equal(await db.prepare('SELECT 1 FROM ' + name).first(), null)
  }
  await request(api, 404)
  const unavailable = await (await request(path, 404)).text()
  assert.ok(!unavailable.includes('observed tokens') && !unavailable.includes(image))
  await request(image, 404)
  await request(api + '/og.png', 404)
  await upload(401)
  await erase(401, auth)
  for (const jwt of [auth, other]) {
    await request(overview, 401, jwt)
    await request(tasks, 401, jwt, create)
  }

  // The same person returning from OAuth has a new Clerk identity.
  const fresh = 'user_' + randomUUID()
  const session = 'sess_' + randomUUID()
  sessions.set(session, fresh)
  const next = token(fresh, session)
  assert.equal((await (await request(overview, 200, next)).json()).data, null)
  await request(tasks, 201, next, create)
  const { data: draft } = await (await request(overview, 200, next)).json()
  assert.notEqual(draft.reportId, task.reportId)
  assert.notEqual(draft.shareId, link.shareId)
  assert.deepEqual([draft.current, draft.isPublic, draft.views, draft.likes], [null, false, 0, 0])
  await request(api, 404)
  assert.equal(refused, 0)
  console.log('Local Worker account deletion passed with synthetic Clerk, D1, queue, SSR and OG')
}

const temp = await mkdtemp(join(tmpdir(), 'wrapped-account-'))
let mf
try {
  mf = await worker(temp)
  await verify(mf)
}
finally {
  await mf?.dispose()
  await rm(temp, { recursive: true, force: true })
}
