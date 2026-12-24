import { readFileSync } from 'node:fs'
import { drizzle } from 'drizzle-orm/d1'
import { createTask, getTask } from './home/server/services/report-tasks.ts'
import { upload } from './home/upload.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { utf8Bytes } from '../shared/wrapped/size.ts'
import { emitReport } from './collector/output.ts'
import { fixture } from './home/test-fixture.ts'
import { synthetic } from './home/synthetic.ts'

test('validated full-year output is compact, complete even on error and byte-counted', () => {
  assert.equal(utf8Bytes('年'), 3)
  for (const [agents, models, gaps, expected] of [
    [1, 5, false, 78112], [1, 37, false, 85209], [5, 5, false, 87425],
    [5, 12, true, 96921], [5, 18, false, 102138], [5, 37, false, 123834], [8, 37, true, 153322],
  ] as const) {
    const report = synthetic(agents, models, gaps)
    assert.equal(report.daily.length, 365)
    assert.equal(report.hourly.length, 24)
    if (gaps) assert.ok(report.unattributed.date && report.warnings.length)
    let out = ''
    let err = ''
    const exit = emitReport(report, (s) => { out += s }, (s) => { err += s })
    assert.equal(out, JSON.stringify(report))
    assert.equal(Buffer.byteLength(out), expected)
    assert.equal(exit, expected > 110000 ? 2 : 0)
    assert.equal(err, exit ? 'REPORT_TOO_LARGE ' + expected + ' > 110000' : '')
  }
})

const report = synthetic(1, 3, false, 30)
const json = JSON.stringify(report)
const other = JSON.stringify(synthetic(1, 4, false, 30))

test('type, actual UTF-8 bytes, credential, schema, consistency, selection and backlog gate admission', async (t) => {
  const { sql, post, messages, queue, status } = await fixture(t)
  assert.equal((await post(json, undefined, 'text/plain')).status, 415)
  assert.equal((await post('字'.repeat(37000))).status, 413)
  assert.equal((await post(new Uint8Array([255]))).status, 400)
  assert.equal((await post('{')).status, 400)
  assert.equal((await post(json, 'ctw1_' + 'f'.repeat(64))).status, 401)
  assert.equal((await post(JSON.stringify({ ...report, prompt: 'private' }))).status, 422)
  assert.equal((await post(JSON.stringify({ ...report, daily: [] }))).status, 422)
  assert.equal((await post(JSON.stringify(synthetic(5, 2, false, 30)))).status, 422)
  queue.metrics = () => ({ backlogCount: 5000 })
  assert.equal((await post(json)).status, 503)
  sql.exec('UPDATE report_tasks SET expires_at=1')
  assert.equal((await post(json)).status, 401)
  assert.equal(status(), 'awaiting_upload')
  assert.equal(messages.length, 0)
  assert.equal(sql.prepare('SELECT * FROM report_submissions').get(), undefined)
})

test('concurrent submission, duplicate delivery and receipt replay store one report', async (t) => {
  const { sql, post, messages, token, status, deliver } = await fixture(t)
  const responses = await Promise.all([post(json), post(json)])
  assert.ok(responses.some(r => r.status === 202))
  assert.equal(messages.length, 1)
  assert.equal(status(), 'queued')
  assert.equal(sql.prepare('SELECT report_json FROM report_submissions').get()?.report_json, null)
  assert.ok(!messages[0]!.includes(token) && !messages[0]!.includes('owner'))
  assert.deepEqual(Object.keys(JSON.parse(messages[0]!)).sort(), ['digest', 'messageId', 'report', 'submittedAt', 'taskId', 'type'])
  assert.equal((await post(other)).status, 409)
  const legacy = JSON.parse(messages[0]!)
  assert.equal(legacy.type, 'report_submission')
  delete legacy.type
  assert.deepEqual(await deliver(['{', JSON.stringify(legacy), ...messages]), ['retry30', 'ack', 'ack'])
  assert.equal(status(), 'ready')
  assert.equal((await post(json)).status, 202)
  assert.equal(messages.length, 1)
  assert.deepEqual(sql.prepare('SELECT report_json FROM report_submissions').all().map(r => r.report_json), [json])
  assert.deepEqual(await deliver([messages[0]!.replace('1.2.0', '1.2.1')], 4), ['retry30'])
  assert.equal(status(), 'ready')
})

test('send errors and lost confirmations recover with one pinned message and no false 202', async (t) => {
  const { sql, queue, post, messages, status, deliver } = await fixture(t)
  const send = queue.send
  queue.send = async () => { throw new Error() }
  assert.equal((await post(json)).status, 503)
  assert.equal(status(), 'awaiting_upload')
  assert.equal((await post(json)).status, 409)
  sql.exec('UPDATE report_submissions SET dispatch_until=0')
  assert.equal((await post(other)).status, 409)
  queue.send = async (value) => { await send(value); throw new Error() }
  assert.equal((await post(json)).status, 503)
  sql.exec('UPDATE report_submissions SET dispatch_until=0')
  queue.send = async (value) => { await send(value); await deliver() }
  const response = await post(json)
  assert.equal(response.status, 202)
  assert.equal((await response.json()).data.status, 'ready')
  assert.equal(messages[0], messages[1])
  assert.equal(status(), 'ready')
})

test('atomic rollback, delayed retry, final failure and late version protection', async (t) => {
  const { sql, task, post, messages, status, deliver, env } = await fixture(t, 3)
  const newer = await task('all')
  sql.exec(readFileSync('scripts/home/drizzle/0004_single_agent_reports.sql', 'utf8'))
  sql.exec(readFileSync('scripts/home/drizzle/0005_report_deletion.sql', 'utf8'))
  sql.exec(readFileSync('scripts/home/drizzle/0006_deletion_schedule.sql', 'utf8'))
  await post(json)
  sql.exec("CREATE TRIGGER fault BEFORE UPDATE OF current_version ON reports BEGIN SELECT RAISE(ABORT, 'temporary'); END")
  assert.deepEqual(await deliver(), ['retry30'])
  assert.equal(status(), 'processing')
  assert.equal(sql.prepare('SELECT report_json FROM report_submissions').get()?.report_json, null)
  sql.exec('DROP TRIGGER fault')
  await newer.post(JSON.stringify(synthetic(5, 5)))
  assert.deepEqual(await deliver([messages[1]!, messages[0]!], 2), ['ack', 'ack'])
  assert.equal(sql.prepare("SELECT current_version FROM reports WHERE id='annual'").get()?.current_version, 2)
  assert.equal(status(), 'ready')
  const failed = await createTask(drizzle(env.WRAPPED_DB), 'owner', 'codex')
  await upload(new Request('https://example.org', { method: 'POST', body: json,
    headers: { Authorization: 'Bearer ' + failed.submissionToken, 'Content-Type': 'application/json' } }), env, failed.taskId)
  const bad = messages[2]!.replace('1.2.0', '1.2.1')
  assert.deepEqual(await deliver([bad], 3), ['retry30'])
  assert.equal((await getTask(drizzle(env.WRAPPED_DB), 'owner', failed.taskId))?.status, 'queued')
  assert.deepEqual(await deliver([bad], 4), ['retry30'])
  assert.equal((await getTask(drizzle(env.WRAPPED_DB), 'owner', failed.taskId))?.status, 'failed')
  assert.equal(sql.prepare("SELECT current_version FROM reports WHERE id='annual'").get()?.current_version, 2)
})

test('exact boundary, full message cap, rate limiting and independent acknowledgements', async (t) => {
  const { post, limiter, messages, deliver } = await fixture(t)
  const exact = json.padEnd(110000)
  assert.equal((await post(exact + ' ')).status, 413)
  assert.equal((await post(exact)).status, 202)
  assert.ok(Buffer.byteLength(messages[0]!) <= 120000)
  assert.deepEqual(await deliver(['x'.repeat(120001), ...messages]), ['retry30', 'ack'])
  limiter.limit = () => ({ success: false })
  const limited = await post(json)
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('Retry-After'), '60')
})
