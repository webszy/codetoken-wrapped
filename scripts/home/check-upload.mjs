// Explicit, low-volume production acceptance only. No real sessions or local histories.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { issue, sha256 } from './credential.ts'
import { synthetic } from './synthetic.ts'
import { sendSyntheticFailure } from './queue-check.mjs'

function remote(sql) {
  try {
    const data = execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute',
      'WRAPPED_DB', '--config', 'wrangler.home.jsonc', '--remote', '--command', sql, '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return JSON.parse(data).at(-1).results
  }
  catch { throw new Error('Synthetic D1 check unavailable') }
}

const mode = process.argv[2]
assert.ok(['--production-success', '--production-failure'].includes(mode))
const failed = mode === '--production-failure'
const id = crypto.randomUUID()
const owner = 'synthetic-063-' + id
const reportId = crypto.randomUUID()
const scope = { id, clerkUserId: owner, year: 2026, agent: 'claude' }
const { token, tokenHash } = await issue(scope, new Date())
const expiredReportId = crypto.randomUUID()
const expired = { ...scope, id: crypto.randomUUID(), agent: 'codex' }
const old = await issue(expired, new Date(Date.now() - 3600000))
const report = synthetic(['claude_messages'], 12, true)
const json = JSON.stringify(report)
const receipt = { taskId: id, messageId: crypto.randomUUID(), submittedAt: Math.floor(Date.now() / 1000), digest: await sha256(json) }
const base = `INSERT INTO reports(id,clerk_user_id,year,agent,share_id,created_at,updated_at)
  VALUES ('${reportId}','${owner}',2026,'claude','${crypto.randomUUID()}',unixepoch(),unixepoch());
  INSERT INTO report_tasks(id,report_id,clerk_user_id,year,agent,status,token_hash,expires_at,created_at,updated_at)
  VALUES ('${id}','${reportId}','${owner}',2026,'claude',${failed ? "'queued',NULL" : "'awaiting_upload','" + tokenHash + "'"},unixepoch()+1800,unixepoch(),unixepoch());`
const fixture = failed
  ? `INSERT INTO report_submissions(task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until)
     VALUES ('${id}','${receipt.messageId}','${receipt.digest}','${tokenHash}',${receipt.submittedAt},0)`
  : `INSERT INTO reports(id,clerk_user_id,year,agent,share_id,created_at,updated_at)
     VALUES ('${expiredReportId}','${owner}',2026,'codex','${crypto.randomUUID()}',unixepoch(),unixepoch());
     INSERT INTO report_tasks(id,report_id,clerk_user_id,year,agent,token_hash,expires_at,created_at,updated_at)
     VALUES ('${expired.id}','${expiredReportId}','${owner}',2026,'codex','${old.tokenHash}',unixepoch()-1,unixepoch()-1801,unixepoch())`
console.log('Private synthetic task', id)
remote(base + fixture)

async function submit(body, expected, credential = token, taskId = id) {
  const r = await fetch('https://wrapped.codetoken.cloud/api/report-tasks/' + taskId + '/submit', {
    method: 'POST', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + credential }, body,
  })
  const result = await r.json()
  console.log(r.status, result.code ?? result.data?.status)
  assert.equal(r.status, expected)
  assert.ok(!/ctw1_|token_hash|sk_live_|clerkUserId|report_json/.test(JSON.stringify(result)))
  if (expected === 202) assert.equal(result.data.taskId, id)
}

if (failed) {
  // One valid V1 document deliberately mismatched to its synthetic receipt.
  await sendSyntheticFailure(receipt, synthetic(['claude_messages'], 5))
  console.log('Dispatched digest mismatch for DLQ validation')
}
else {
  await submit(json, 401, 'ctw1_' + '0'.repeat(64))
  await submit(json, 401, old.token, expired.id)
  await submit('{', 400)
  await submit(JSON.stringify(synthetic(8, 37, true)), 413)
  await submit(JSON.stringify({ ...report, prompt: 'synthetic' }), 422)
  await submit(JSON.stringify({ ...report, daily: [] }), 422)
  await submit(JSON.stringify(synthetic()), 422)
  await submit(json, 202)
  await submit(json, 202)
  await submit(JSON.stringify(synthetic(['claude_messages'], 5)), 409)
}
for (let i = 0; i < 12; i++) {
  await wait(failed ? 13000 : 2500)
  const rows = remote(`SELECT t.status, r.status AS availability, r.is_public, s.version, r.current_version,
    s.report_json, s.digest, t.updated_at-s.submitted_at AS elapsed
    FROM report_tasks t JOIN reports r ON t.report_id=r.id JOIN report_submissions s ON t.id=s.task_id
    WHERE t.id='${id}' AND t.clerk_user_id='${owner}' AND r.id='${reportId}'`)
  assert.equal(rows.length, 1)
  const row = rows[0]
  console.log(row.status, row.availability, row.version, row.current_version, row.elapsed, 'seconds')
  assert.equal(row.is_public, 0)
  if (row.status === (failed ? 'failed' : 'ready')) {
    assert.ok(row.digest === receipt.digest)
    if (failed) {
      assert.equal(row.availability, 'draft')
      assert.ok(row.report_json === null && row.current_version === null)
    }
    else {
      assert.equal(row.availability, 'ready')
      assert.equal(row.current_version, row.version)
      assert.ok(row.report_json === json)
      console.log('Verified exact persisted JSON', Buffer.byteLength(json), 'bytes')
      await submit(json, 202)
    }
    break
  }
  assert.ok(i < 11, 'No terminal state observed')
}
