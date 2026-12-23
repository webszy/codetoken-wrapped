// Production guest probes. Do not send credentials or log response payloads.
import assert from 'node:assert/strict'

const origin = 'https://wrapped.codetoken.cloud'
const base = '/api/report-tasks'
const path = base + '/' + crypto.randomUUID()
for (const [route, body] of [
  [base, { agent: 'all' }],
  [base, { agent: 'codex', userId: 'untrusted', year: 2025 }],
  [path],
  [path + '/reissue', { tokenVersion: 1 }],
]) {
  const method = body ? 'POST' : 'GET'
  const res = await fetch(origin + route, {
    method, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Origin: origin },
    body: JSON.stringify(body),
  })
  console.log(method, route, res.status, res.headers.get('cache-control'))
  assert.equal(res.status, 401)
  assert.match(res.headers.get('cache-control') ?? '', /no-store/)
  const payload = await res.json()
  assert.ok(payload.success === false && payload.code === 'UNAUTHORIZED' && payload.data === null)
  assert.ok(!/submissionToken|tokenHash|sk_live_|ctw1_/.test(JSON.stringify(payload)))
}
