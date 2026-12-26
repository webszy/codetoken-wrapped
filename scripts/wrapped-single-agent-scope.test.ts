import { forNitro } from './home/owner-request.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drizzle } from 'drizzle-orm/d1'
import { validateReport } from '../shared/wrapped/consistency.ts'
import { sha256 } from './home/credential.ts'
import { taskEndpoint } from './home/server/services/endpoint.ts'
import { getReportBody } from './home/server/services/report-body.ts'
import { createTask } from './home/server/services/report-tasks.ts'
import { fixture } from './home/test-fixture.ts'
import { synthetic } from './home/synthetic.ts'

for (const [count, reason] of [[2, 'missing coverage'], [8, 'reserved sources']] as const) {
  test('legacy All rejects ' + reason + ' at admission and independently at consumption', async (t) => {
    const f = await fixture(t, undefined, 'all')
    const complete = synthetic(5, 1, false, 1)
    assert.equal((await f.post(JSON.stringify(complete))).status, 202)
    assert.deepEqual(await f.deliver(), ['ack'])
    const pointer = () => f.sql.prepare("SELECT id,share_id,current_version FROM reports WHERE id='annual'").get()
    const saved = pointer()
    // Seed an already-issued historical task. The public creation path is closed.
    const old = await f.task('all')
    const report = synthetic(count, 1, false, 1)
    assert.ok(validateReport(report).ok)
    const json = JSON.stringify(report)
    const rejected = await old.post(json)
    assert.equal(rejected.status, 422)
    assert.equal((await rejected.json()).code, 'SCOPE_MISMATCH')
    assert.equal(f.messages.length, 1)
    assert.equal(f.sql.prepare('SELECT count(*) n FROM report_submissions').get()!.n, 1)

    const messageId = crypto.randomUUID()
    const digest = await sha256(json)
    f.sql.prepare(`INSERT INTO report_submissions(task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until)
      SELECT id,?,?,token_hash,42,43 FROM report_tasks WHERE id=?`).run(messageId, digest, old.id)
    f.sql.prepare("UPDATE report_tasks SET status='queued', token_hash=NULL WHERE id=?").run(old.id)
    const delivery = JSON.stringify({ taskId: old.id, messageId, submittedAt: 42, digest, report })
    assert.deepEqual(await f.deliver([delivery], 4), ['retry30'])
    assert.equal(old.status(), 'failed')
    assert.equal(f.sql.prepare('SELECT report_json FROM report_submissions WHERE task_id=?').get(old.id)!.report_json, null)
    assert.deepEqual(pointer(), saved)
    const fresh = await createTask(drizzle(f.env.WRAPPED_DB), 'owner', 'codex')
    assert.notEqual(fresh.reportId, saved!.id)
    assert.deepEqual(await f.deliver([delivery], 4), ['retry30'])
    assert.equal(f.sql.prepare('SELECT current_version FROM reports WHERE id=?').get(fresh.reportId)!.current_version, null)
  })
}

test('already published partial All retains its exact bytes and acknowledges only matching replay', async (t) => {
  const f = await fixture(t, 6, 'all')
  const report = synthetic(2, 1, false, 1)
  const json = JSON.stringify(report)
  const digest = await sha256(json)
  const messageId = crypto.randomUUID()
  f.sql.prepare(`INSERT INTO report_submissions(task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until,report_json)
    SELECT id,?,?,token_hash,1,1,? FROM report_tasks WHERE id=?`).run(messageId, digest, json, f.id)
  f.sql.exec("UPDATE report_tasks SET status='ready', token_hash=NULL; UPDATE reports SET status='ready',current_version=1")
  const changes = () => f.sql.prepare('SELECT total_changes() n').get()!.n
  const before = changes()
  assert.deepEqual((await getReportBody(f.env.WRAPPED_DB, 'owner', 'annual', 1, f.id, true))?.report, report)
  assert.equal((await f.post(json)).status, 202)
  assert.equal((await f.post(JSON.stringify(synthetic(2, 1, false, 2)))).status, 422)
  assert.deepEqual(await f.deliver([JSON.stringify({ taskId: f.id, messageId, digest, submittedAt: 1, report })]), ['ack'])
  assert.equal(f.sql.prepare('SELECT report_json FROM report_submissions WHERE version=1').get()!.report_json, json)
  assert.equal(changes(), before)
})

test('a live Antigravity task requires the IDE coverage row even for a CLI-only observation', async (t) => {
  const f = await fixture(t, 5, 'antigravity')
  const single = synthetic(['antigravity_cli_sqlite'], 1, false, 1)
  assert.ok(validateReport(single).ok)
  assert.equal((await f.post(JSON.stringify(single))).status, 422)
  assert.equal(f.messages.length, 0)
  const complete = structuredClone(single)
  const observed = complete.coverage.agents[0]!
  complete.coverage.agents.push({ ...observed, agentId: 'antigravity-ide', status: 'not_detected', sources: [],
    firstRecordAt: null, lastRecordAt: null, timePrecision: 'none', omittedRecords: 0,
    tokenCoverage: { totalTokens: 'none', inputTokens: 'none', outputTokens: 'none',
      cachedReadTokens: 'none', cacheCreationTokens: 'none', reasoningTokens: 'none' } })
  complete.selection.selectedAgentIds.push('antigravity-ide')
  assert.ok(validateReport(complete).ok)
  assert.equal((await f.post(JSON.stringify(complete))).status, 202)
  assert.deepEqual(await f.deliver(), ['ack'])
})

test('owner creation endpoint rejects obsolete, absent and unknown selections before D1 writes', async (t) => {
  const f = await fixture(t)
  let body = {}
  let status = 200
  const helpers = {
    defineEventHandler: (fn: unknown) => fn, getRouterParam: () => undefined,
    setResponseHeader: () => {}, setResponseStatus: (_: unknown, code: number) => { status = code },
    getRequestHeader: (_: unknown, name: string) =>
      ({ origin: 'https://wrapped.codetoken.cloud', 'content-type': 'application/json' })[name],
  }
  Object.assign(globalThis, helpers)
  t.after(() => { for (const key of Object.keys(helpers)) Reflect.deleteProperty(globalThis, key) })
  const create = taskEndpoint('create')
  const event = { path: '/api/report-tasks', context: { auth: () => ({ isAuthenticated: true, userId: 'signed-in' }),
    cloudflare: { get request() {
      return forNitro(new Request('https://wrapped.codetoken.cloud', { method: 'POST', body: JSON.stringify(body) }))
    }, env: { ...f.env, TASK_MUTATE: f.limiter } } } } as unknown as Parameters<typeof create>[0]
  for (body of [{ agent: 'codex' }, { operation: 'regenerate', agent: 'codex' }, { operation: 'create', agent: 'all' },
    { operation: 'create', agent: 'legacy' }, {}, { operation: 'create', agent: 'cursor' }]) {
    assert.equal((await create(event)).code, 'INVALID_REQUEST')
    assert.equal(status, 400)
  }
  assert.equal(f.sql.prepare("SELECT count(*) n FROM reports WHERE clerk_user_id='signed-in'").get()!.n, 0)
  body = { operation: 'create', agent: 'claude' }
  assert.ok((await create(event)).success)
  assert.equal(status, 201)
  body = { operation: 'regenerate', agent: 'claude', reportId: crypto.randomUUID() }
  assert.deepEqual(await create(event), { success: false, code: 'REPORT_CONFLICT', data: null })
  assert.equal(status, 409)
})
