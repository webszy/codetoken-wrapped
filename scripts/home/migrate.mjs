import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { isPreflightQuery, preflight, readWriteFence } from './preflight.mjs'

const config = JSON.parse(readFileSync(new URL('../../wrangler.home.jsonc', import.meta.url)))
const binding = config.d1_databases.find(db => db.binding === 'WRAPPED_DB')
const journal = JSON.parse(readFileSync(new URL('./drizzle/meta/_journal.json', import.meta.url)))
const names = journal.entries.map((entry, i) => {
  if (entry.idx !== i || !entry.tag.startsWith(String(i).padStart(4, '0') + '_')) throw new Error()
  return entry.tag + '.sql'
})
const ledger = 'SELECT name FROM d1_migrations ORDER BY id'
const catalog = `SELECT type,name,sql FROM sqlite_master
  WHERE name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name<>'d1_migrations'
  ORDER BY name,type`

// Pin the reviewed production tuple independently of shell overrides. Never
// print the account or token. Changing targets requires a reviewed code change.
export function verifyTarget(account, target = config) {
  const [db] = target.d1_databases
  const key = JSON.stringify([account, target.name, db.binding, db.database_id])
  if (target.d1_databases.length !== 1 || target.account_id && target.account_id !== account
    || !/^[a-f0-9]{32}$/.test(account ?? '')
    || createHash('sha256').update(key).digest('hex') !== '409c42afd19d485589ff5608d87a19476a4c66ba65c4987f8c562b4736f9174b') {
    throw new Error('TARGET_MISMATCH')
  }
}

function checkLedger(rows) {
  if (rows.length < 4 || rows.length > names.length || rows.some((row, i) => row.name !== names[i])) {
    throw new Error('INVALID_JOURNAL')
  }
}

// Replay only into an empty, in-memory verifier. This includes CHECK/FK clauses,
// partial indexes and hand-written triggers not fully represented by Drizzle.
async function checkStructure(read, count) {
  const reference = new DatabaseSync(':memory:')
  try {
    for (const name of names.slice(0, count)) reference.exec(readFileSync(new URL('./drizzle/' + name, import.meta.url), 'utf8'))
    const expected = reference.prepare(catalog).all()
    const actual = await read(catalog)
    const normalized = sql => sql.replace(/'([^']|'')*'|\s+/g, part => part.startsWith("'") ? part : ' ').trim()
    if (actual.length !== expected.length || expected.some(({ type, name, sql }, i) =>
      actual[i].type !== type || actual[i].name !== name || normalized(actual[i].sql) !== normalized(sql))) {
      throw new Error('SCHEMA_MISMATCH')
    }
  }
  finally { reference.close() }
}

export async function readiness(read, log = console.log, requireFence = false) {
  const applied = await read(ledger)
  checkLedger(applied)
  await checkStructure(read, applied.length)
  const result = await preflight(read)
  log(JSON.stringify(result))
  if (Object.keys(result.errors).length) throw new Error('INVALID_HISTORY')
  if (applied.length !== names.length) throw new Error('MIGRATION_REQUIRED')
  const blocked = await readWriteFence(read)
  if (requireFence && !blocked) throw new Error('WRITE_FENCE_REQUIRED')
  // Deploying a verified forward fix while fenced is safe. Never unlock D1 here.
  log(blocked ? 'DATABASE_READY_WRITES_BLOCKED' : 'DATABASE_READY')
  return blocked
}

// Only for databases which have never run 0004. Move exactly one existing
// statement in the ephemeral execution plan. Never replay or edit released SQL.
export function indexedBackfill(sql) {
  const parts = sql.split('--> statement-breakpoint')
  const index = parts.findIndex(s => s.trim() === 'CREATE INDEX submissions_report_version ON report_submissions(report_id,version) WHERE report_json IS NOT NULL;')
  const update = parts.findIndex(s => s.includes('WITH source_product'))
  if (update < 1 || index <= update || !parts[update - 1].includes('UPDATE report_submissions SET report_id=')) throw new Error()
  parts.splice(update, 0, ...parts.splice(index, 1))
  return parts.join('--> statement-breakpoint')
}

// Use the same database ID as the write step. Never send body rows through
// Wrangler's console/debug logs, a shell argument, a dump or a temporary file.
export function remoteReader() {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env
  if (!token || !/^[a-f0-9]{32}$/.test(account ?? '')) throw new Error()
  return async (sql, params = []) => {
    if (!/^SELECT\s/i.test(sql) || sql.includes(';')
      || (sql !== ledger && sql !== catalog && !isPreflightQuery(sql))
      || params.length !== (sql.includes('?') ? 1 : 0)
      || params.some(n => !Number.isSafeInteger(n) || n < 0)) throw new Error()
    const url = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/d1/database/' + binding.database_id + '/query'
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, params }),
    })
    if (!response.ok) throw new Error()
    const data = await response.json()
    const row = data.result?.[0]
    if (data.success !== true || !Array.isArray(data.result) || data.result.length !== 1
      || row?.success !== true || row.meta?.rows_written !== 0 || !Array.isArray(row.results)) throw new Error()
    return row.results
  }
}

export async function guardedMigration(read, apply, frozen, log = console.log) {
  if (!frozen) throw new Error()
  const applied = await read(ledger)
  checkLedger(applied)
  const result = await preflight(read)
  log(JSON.stringify(result))
  if (Object.keys(result.errors).length) throw new Error()
  if (applied.length === names.length) return
  const pending = names.slice(applied.length).map((name) => {
    const sql = readFileSync(new URL('./drizzle/' + name, import.meta.url), 'utf8')
    return { name, sql: name === '0004_single_agent_reports.sql' ? indexedBackfill(sql) : sql }
  })
  await apply(pending)
  const recorded = await read(ledger)
  if (recorded.length !== names.length || recorded.some((row, i) => row.name !== names[i])) throw new Error()
  log(JSON.stringify({ applied: pending.length }))
}

function runWrangler(pending, localPath, env = process.env) {
  const dir = mkdtempSync(join(tmpdir(), 'wrapped-migrate-'))
  try {
    for (const { name, sql } of pending) writeFileSync(join(dir, name), sql)
    const file = join(dir, 'wrangler.json')
    writeFileSync(file, JSON.stringify({ name: config.name, ...(!localPath && { account_id: process.env.CLOUDFLARE_ACCOUNT_ID }), compatibility_date: config.compatibility_date,
      d1_databases: [{ ...binding, migrations_dir: '.' }] }))
    const run = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'migrations', 'apply',
      'WRAPPED_DB', '--config', file, ...(localPath ? ['--local', '--persist-to', localPath] : ['--remote'])], { stdio: localPath ? 'inherit' : 'ignore', env: { ...env, CI: 'true' } })
    if (run.status !== 0) throw new Error()
  }
  finally { rmSync(dir, { recursive: true, force: true }) }
}

export function initLocal(parent = tmpdir(), env = process.env) {
  const localPath = mkdtempSync(join(parent, 'wrapped-local-'))
  const steps = names.map(name => ({ name, sql: readFileSync(new URL('./drizzle/' + name, import.meta.url), 'utf8') }))
  steps[4].sql = indexedBackfill(steps[4].sql)
  runWrangler(steps, localPath, env)
  return localPath
}

async function main([mode, option, file, ...extra]) {
  const readOnly = ['--check', '--readiness', '--rollback-check'].includes(mode)
  if (extra.length || (!readOnly && (option || file))) throw new Error()
  if (mode === '--init-local' && !file) {
    const localPath = initLocal()
    console.log(localPath)
    return
  }
  if (mode === '--apply' && !file) {
    if (process.env.WRAPPED_WRITES_FROZEN !== 'confirmed') throw new Error()
    // This operator assertion is not a lock. Keep all producers, consumers,
    // scheduled jobs and manual writes quiescent through the entire cutover.
    verifyTarget(process.env.CLOUDFLARE_ACCOUNT_ID)
    const read = remoteReader()
    const applied = await read(ledger)
    checkLedger(applied)
    await checkStructure(read, applied.length)
    await guardedMigration(read, pending => runWrangler(pending), process.env.WRAPPED_WRITES_FROZEN === 'confirmed')
    return readiness(read)
  }
  if (!readOnly) throw new Error()
  let db
  try {
    if (option === '--local' && file) db = new DatabaseSync(file, { readOnly: true })
    else if (option !== '--remote' || file) throw new Error()
    if (!db && mode !== '--check') verifyTarget(process.env.CLOUDFLARE_ACCOUNT_ID)
    const read = db ? (sql, params = []) => db.prepare(sql).all(...params) : remoteReader()
    if (mode !== '--check') return await readiness(read, console.log, mode === '--rollback-check')
    const result = await preflight(read)
    console.log(JSON.stringify(result))
    if (Object.keys(result.errors).length) process.exitCode = 1
  }
  finally { db?.close() }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    const safe = ['TARGET_MISMATCH', 'INVALID_JOURNAL', 'SCHEMA_MISMATCH', 'INVALID_HISTORY', 'MIGRATION_REQUIRED',
      'INVALID_HOME_CONTROL', 'WRITE_FENCE_REQUIRED']
    console.error(safe.includes(error.message) ? error.message : 'WRAPPED_MIGRATION_BLOCKED')
    process.exitCode = 1
  })
}
