// Operator-only checks. Never send Wrangler auth outside the Cloudflare API.
import { execFileSync } from 'node:child_process'

const root = 'https://api.cloudflare.com/client/v4/accounts/d44223ee73c4210abdaf28c3a7dcffe6/queues'
const main = 'codetoken-wrapped-submissions'
const dead = 'codetoken-wrapped-dead'

async function api(path, body) {
  let token
  try {
    token = JSON.parse(execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js',
      'auth', 'token', '--json', '--config', 'wrangler.home.jsonc'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).token
  }
  catch { throw new Error('Wrangler authentication failed') }
  if (!token) throw new Error('Wrangler authentication required')
  const response = await fetch(root + path, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error('Queues API HTTP ' + response.status)
  return (await response.json()).result
}

export async function findQueue(name) {
  const rows = await api('?name=' + encodeURIComponent(name))
  const row = rows.find(q => q.queue_name === name)
  if (!row || !/^[a-f0-9]{32}$/.test(row.queue_id)) throw new Error('Missing queue')
  return row.queue_id
}

export async function sendSyntheticFailure(receipt, report) {
  const id = await findQueue(main)
  const result = await api('/' + id + '/messages', {
    content_type: 'text', body: JSON.stringify({ ...receipt, report }),
  })
  return result?.metadata?.metrics?.backlog_count
}

if (import.meta.main) {
  for (const name of [main, dead]) {
    const id = await findQueue(name)
    const queue = await api('/' + id)
    console.log(name, queue.settings, queue.consumers.map(c => ({
      worker: c.script_name ?? c.service ?? c.type, dead: c.dead_letter_queue, settings: c.settings,
    })))
    try {
      const metrics = await api('/' + id + '/metrics')
      console.log(Object.fromEntries(Object.entries(metrics).filter(([key]) => /backlog|oldest/.test(key))))
    }
    catch { console.log('Queue metrics unavailable') }
  }
}
