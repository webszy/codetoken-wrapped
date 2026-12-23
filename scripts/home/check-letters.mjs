// Explicit operator acceptance only. Creates one private synthetic report.
// No browser cookies, login bypass, real history, or test endpoints.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { issue } from './credential.ts'
import { collection, createLetterTask, renewLetterTask } from './letters/owner.ts'
import { issueLetter, products } from './letters/scope.ts'
import { synthetic } from './synthetic.ts'
import { sample } from './synthetic-letters.ts'

assert.equal(process.argv[2], '--production')
const origin = 'https://wrapped.codetoken.cloud'
const reportId = crypto.randomUUID()
const owner = 'synthetic-064-' + reportId
const statsId = crypto.randomUUID()
const reportPath = '/api/reports/' + reportId
const statsPath = '/api/report-tasks/' + statsId + '/submit'

// Wrangler CLI takes SQL text. Only server-generated IDs, hashes, enums and
// integers can be substituted. Never pass prose or submission credentials.
function remote(command, ...values) {
  let bound = 0
  const sql = command.replaceAll('?', () => {
    const value = values[bound++]
    if (Number.isSafeInteger(value)) return String(value)
    assert.ok(typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value))
    return "'" + value + "'"
  })
  assert.equal(bound, values.length)
  try {
    const output = execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'execute',
      'WRAPPED_DB', '--config', 'wrangler.home.jsonc', '--remote', '--command', sql, '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 })
    return JSON.parse(output).at(-1).results
  }
  catch { throw new Error('Synthetic D1 check unavailable') }
}

const db = {
  prepare: sql => ({
    bind: (...args) => ({
      first: () => remote(sql, ...args)[0] ?? null,
      all: () => ({ results: remote(sql, ...args) }),
    }),
  }),
}
async function request(label, path, expected, body, token, confirmed = true) {
  const headers = { 'Content-Type': 'application/json', 'Origin': origin }
  if (token) headers.Authorization = 'Bearer ' + token
  if (confirmed) headers['X-Letter-Confirmed'] = 'true'
  const res = await fetch(origin + path, {
    method: body ? 'POST' : 'GET', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(25000),
    headers, body: body && JSON.stringify(body),
  })
  const result = await res.json()
  console.log(label, res.status, result.code ?? result.data?.status)
  assert.equal(res.status, expected)
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.ok(!/ctl1_|ctw1_|tokenHash|clerkUserId|retrospective|outlook/.test(JSON.stringify(result)))
  return result
}
async function snapshot(expected) {
  for (let i = 0; i < 9; i++) {
    await wait(2500)
    const state = await collection(db, owner, reportId)
    if (state && state.received === expected) {
      assert.equal(state.expected, 4)
      assert.ok(!/submissionToken|ctl1_|tokenHash|clerkUserId/.test(JSON.stringify(state)))
      console.log('D1', state.version, state.received, '/', state.expected, state.slots.map(s => s.status))
      return state
    }
  }
  throw new Error('Collection did not reach the expected state')
}

console.log('Private report', reportId)
await request('guest read', reportPath + '/letters', 401)
await request('guest issue', reportPath + '/letter-tasks', 401, { agent: 'codex', version: 1 })
await request('guest renew', '/api/letter-tasks/' + crypto.randomUUID() + '/reissue', 401, { tokenVersion: 1 })
const stats = await issue({ id: statsId, clerkUserId: owner, year: 2026, agent: 'all' }, new Date())
remote(`INSERT INTO reports(id,clerk_user_id,year,share_id,created_at,updated_at)
  VALUES (?,?,2026,?,unixepoch(),unixepoch());
  INSERT INTO report_tasks(id,report_id,clerk_user_id,year,agent,token_hash,expires_at,created_at,updated_at)
  VALUES (?,?,?,2026,'all',?,unixepoch()+1800,unixepoch(),unixepoch())`,
reportId, owner, crypto.randomUUID(), statsId, reportId, owner, stats.tokenHash)
await request('typed stats', statsPath, 202, synthetic(5, 3, false, 30), stats.token)
const { version } = await snapshot(0)
assert.equal(await collection(db, 'other-synthetic', reportId), null)
const tasks = {}
for (const agent of products) {
  const task = await createLetterTask(db, owner, reportId, version, agent)
  assert.ok(task.submissionToken)
  tasks[agent] = task
}
const path = task => '/api/letter-tasks/' + task.taskId + '/submit'
const first = tasks.codex
const firstPath = path(first)
const copy = sample('codex')
await request('wrong scope', firstPath, 401, copy, stats.token)
await request('wrong direction', statsPath, 401, copy, first.submissionToken)
await request('wrong slot', firstPath, 403, sample('grok'), first.submissionToken)
await request('wrong task', firstPath, 401, copy, tasks.grok.submissionToken)
await request('missing consent', firstPath, 400, copy, first.submissionToken, false)
await request('extra fields', firstPath, 422, { ...copy, memory: 'synthetic' }, first.submissionToken)
await request('length', firstPath, 422, { ...copy, outlook: '愿'.repeat(201) }, first.submissionToken)
await request('bytes', firstPath, 413, { ...copy, outlook: '愿'.repeat(1500) }, first.submissionToken)
await request('first', firstPath, 202, copy, first.submissionToken)
await request('replay', firstPath, 202, copy, first.submissionToken)
await request('overwrite', firstPath, 409, { ...copy, outlook: '愿你继续探索。' }, first.submissionToken)
await snapshot(1)
assert.equal((await createLetterTask(db, owner, reportId, version, 'codex')).error, 'ALREADY_RECEIVED')
const grok = tasks.grok
const old = await issueLetter({ id: grok.taskId, clerkUserId: owner, reportId, year: 2026, version, agent: 'grok',
  tokenVersion: 1 }, Date.now() - 3600000)
remote(`UPDATE letter_tasks SET created_at=unixepoch()-3600,expires_at=?,token_hash=?
  WHERE id=? AND report_id=? AND clerk_user_id=? AND status='awaiting_letter' AND agent='grok'`,
old.expiresAt, old.hash, grok.taskId, reportId, owner)
assert.equal((await request('expired', path(grok), 401, sample('grok'), old.token)).code, 'TOKEN_EXPIRED')
tasks.grok = await renewLetterTask(db, owner, grok.taskId, 1)
assert.equal(tasks.grok.tokenVersion, 2)
await request('revoked', path(grok), 401, sample('grok'), old.token)
for (const agent of products.slice(1)) {
  const task = tasks[agent]
  await request(agent, path(task), 202, sample(agent), task.submissionToken)
}
const final = await snapshot(4)
for (const slot of final.slots) {
  assert.ok(JSON.stringify({ agent: slot.agent, ...slot.letter }) === JSON.stringify(sample(slot.agent)))
}
const [row] = remote(`SELECT r.status,r.is_public,count(l.id) AS n FROM reports r
  JOIN report_letters l ON l.report_id=r.id AND l.version=r.current_version
  WHERE r.id=? AND r.clerk_user_id=? GROUP BY r.id`, reportId, owner)
assert.deepEqual(row, { status: 'ready', is_public: 0, n: 4 })
console.log('Verified all four exact letters and private ready report')
