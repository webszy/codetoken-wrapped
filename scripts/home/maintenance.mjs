// Operator CLI only. No HTTP route, arbitrary SQL or implicit release of the fence.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { readiness, remoteReader, verifyTarget } from './migrate.mjs'

const config = JSON.parse(readFileSync(new URL('../../wrangler.jsonc', import.meta.url)))
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env

async function request(path, body) {
  const response = await fetch('https://api.cloudflare.com/client/v4/accounts/' + account + path, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    ...(body && { body: JSON.stringify(body) }),
  })
  if (!response.ok) throw new Error('Control plane unavailable')
  const data = await response.json()
  if (data.success !== true || !data.result) throw new Error('Invalid control response')
  return data.result
}

async function verifyRuntime(get, version, paused) {
  const worker = '/workers/scripts/' + config.name
  const { deployments } = await get(worker + '/deployments')
  const current = deployments.sort((a, b) => b.created_on.localeCompare(a.created_on))[0].versions
  if (current.length !== 1 || !current[0].version_id || current[0].percentage !== 100
    || ((paused || version !== undefined) && current[0].version_id !== version)) {
    throw new Error('Unexpected traffic')
  }
  const { bindings } = await get(worker + '/settings')
  if (!bindings.some(b => b.type === 'd1' && b.name === 'WRAPPED_DB' && b.id === config.d1_databases[0].database_id)
    || !bindings.some(b => b.type === 'queue' && b.name === 'REPORT_QUEUE' && b.queue_name === config.queues.producers[0].queue)) {
    throw new Error('Unexpected bindings')
  }
  const { schedules } = await get(worker + '/schedules')
  const expected = paused ? [] : config.triggers.crons
  if (!Array.isArray(schedules) || schedules.length !== expected.length
    || !expected.every(cron => schedules.some(s => s.cron === cron))) throw new Error('Unexpected schedule')
  for (const { queue } of config.queues.consumers) {
    const list = await get('/queues?queue_name=' + encodeURIComponent(queue))
    const id = list.find(q => q.queue_name === queue)?.queue_id
    if (!/^[0-9a-f]{32}$/.test(id)) throw new Error('Missing queue')
    const q = await get('/queues/' + id)
    const [consumer] = q.consumers
    if (q.queue_name !== queue || q.queue_id !== id || (q.settings.delivery_paused ?? false) !== paused
      || q.consumers.length !== 1 || (consumer.script ?? consumer.service) !== config.name) {
      throw new Error('Unexpected queue state')
    }
  }
  return current[0].version_id
}

export function verifyPaused(get, version) {
  return verifyRuntime(get, version, true)
}

export function checkOnline(version, get = request) {
  return verifyRuntime(get, version, false)
}

export async function checkWindow(unlock = false) {
  verifyTarget(account, config)
  const { WRAPPED_WRITES_FROZEN: frozen, WRAPPED_PREVIOUS_VERSION: previous, WRAPPED_VERIFIED_VERSION: verified } = process.env
  if (!token || frozen !== 'confirmed' || !previous || (unlock && (!verified || verified === previous))) {
    throw new Error('Maintenance window required')
  }
  await verifyPaused(request, unlock ? verified : previous)
}

export async function changeFence(action, read, check, write, log = console.log) {
  if (!['lock', 'unlock'].includes(action)) throw new Error('Invalid operation')
  const unlock = action === 'unlock'
  const before = await readiness(read, log, unlock)
  if (before !== unlock) throw new Error('Unexpected fence state')
  await check(unlock)
  const value = unlock ? 0 : 1
  const [row] = await write({
    sql: 'UPDATE home_control SET writes_blocked=? WHERE id=1 AND writes_blocked=? RETURNING writes_blocked',
    params: [value, 1 - value],
  })
  if (row.success !== true || row.meta.changes !== 1 || row.results.length !== 1 || row.results[0].writes_blocked !== value) {
    throw new Error('Fence change not confirmed')
  }
  if (await readiness(read, log, !unlock) !== !unlock) throw new Error('Unexpected fence state')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    verifyTarget(account, config)
    if (process.argv.length !== 3) throw new Error()
    await changeFence(process.argv[2], remoteReader(), checkWindow,
      body => request('/d1/database/' + config.d1_databases[0].database_id + '/query', body))
  }
  catch {
    console.error('MAINTENANCE_CHECK_FAILED — recheck database and triggers before proceeding')
    process.exitCode = 1
  }
}
