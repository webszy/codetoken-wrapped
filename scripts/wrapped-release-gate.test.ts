import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { guardedDeployment, packagedConfig } from './home/release-gate.mjs'
import { guardedMigration, readiness, remoteReader, verifyTarget } from './home/migrate.mjs'
import { history, migrations, snapshotReader } from './home/migration-benchmark.mjs'
import { preflight } from './home/preflight.mjs'

function connect(db: DatabaseSync) {
  return (sql: string, args: number[] = []) => db.prepare(sql).all(...args)
}

function upgrade(db: DatabaseSync, start: number, end: number) {
  for (const step of migrations.slice(start, end)) {
    db.exec(step.sql)
    db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(step.name)
  }
}

test('0011 preserves V1 data, blocks new reports for pending owners and respects the maintenance fence', async (t) => {
  const db = await history(4, 'varied')
  t.after(() => db.close())
  upgrade(db, 4, 11)
  const read = connect(db)
  const quiet = () => {}
  await assert.rejects(readiness(read, quiet), /MIGRATION_REQUIRED/)
  const snapshot = snapshotReader(db)
  const before = snapshot()
  await guardedMigration(read, (pending: typeof migrations) => {
    assert.deepEqual(pending.map(step => step.name), ['0011_account_deletions.sql'])
    upgrade(db, 11, migrations.length)
  }, true, quiet)
  assert.deepEqual(snapshot(), before)
  assert.equal(await readiness(read, quiet), false)
  const start = db.prepare('INSERT INTO account_deletions(owner_hash,clerk_user_id) VALUES (?,?)')
  const create = db.prepare(`INSERT INTO reports(id,clerk_user_id,year,agent,share_id,created_at,updated_at)
    VALUES (?, ?, 2025, 'codex', ?, 0, 0)`)
  start.run('a'.repeat(64), 'fixture1')
  assert.throws(() => create.run('draft', 'fixture1', 'share'), /account deleting/)
  create.run('draft', 'unrelated', 'share')
  assert.throws(() => db.exec("UPDATE reports SET clerk_user_id='fixture1' WHERE id='draft'"), /immutable report scope/)
  db.exec('UPDATE home_control SET writes_blocked=1')
  assert.throws(() => start.run('b'.repeat(64), 'fixture2'), /writes blocked/)
  assert.throws(() => db.exec('UPDATE account_deletions SET clerk_user_id=NULL'), /writes blocked/)
  assert.throws(() => db.exec('DELETE FROM account_deletions'), /writes blocked/)
})

test('remote CLI executes every production preflight query through a query-only D1 stand-in', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'wrapped-cli-'))
  const db = await history(8, 'varied')
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  upgrade(db, 4, 7)
  const mock = join(dir, 'mock.mjs')
  const file = join(dir, 'history.db')
  db.prepare('VACUUM INTO ?').run(file)
  writeFileSync(mock, `import { DatabaseSync } from 'node:sqlite'
    const db = new DatabaseSync(process.env.SAMPLE, {readOnly:true})
    globalThis.fetch = async (url, init) => {
      const {sql,params} = JSON.parse(init.body)
      if (!url.endsWith('/query') || init.redirect !== 'error' || !init.signal) throw Error()
      if (process.env.FAULT === 'timeout') throw new DOMException('timeout','TimeoutError')
      const result = {success:true, results:db.prepare(sql).all(...params), meta:{rows_written:0}}
      if (process.env.FAULT === 'writes') result.meta.rows_written = 1
      if (process.env.FAULT === 'bad') result.results = {}
      return Response.json({success:true,result:[result]})
    }`)
  function run(fault = '') {
    return spawnSync(process.execPath, ['--import', mock, 'scripts/home/migrate.mjs', '--check', '--remote'], {
      encoding: 'utf8', env: { SAMPLE: file, FAULT: fault, CLOUDFLARE_API_TOKEN: 'local-only', CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32) },
    })
  }
  const result = run()
  assert.equal(result.status, 0)
  assert.deepEqual(JSON.parse(result.stdout), { reports: 8, versions: 12, letters: 4, errors: {} })
  const previous = new DatabaseSync(file)
  await guardedMigration(connect(previous), (pending: typeof migrations) => {
    assert.deepEqual(pending.map(step => step.name), ['0007_home_control.sql', '0008_letter_visibility.sql', '0009_engagement.sql', '0010_business_analytics.sql', '0011_account_deletions.sql'])
    upgrade(previous, 7, migrations.length)
  }, true, () => {})
  previous.close()
  const current = run()
  assert.equal(current.status, 0)
  assert.equal(current.stdout, result.stdout)
  for (const fault of ['timeout', 'writes', 'bad']) {
    const rejected = run(fault)
    assert.equal(rejected.status, 1)
    assert.match(rejected.stderr, /WRAPPED_MIGRATION_BLOCKED/)
  }
  const corrupt = new DatabaseSync(file)
  corrupt.exec("UPDATE report_submissions SET report_json='{}' WHERE version=11")
  corrupt.close()
  const bad = run()
  assert.equal(bad.status, 1)
  assert.equal(JSON.parse(bad.stdout).errors.digest, 1)
  assert.doesNotMatch(bad.stdout + bad.stderr, /fixture|0000-|local-only|report_json/)
})

test('remote allowlist and response validation fail closed before migration', async (t) => {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID
  const token = process.env.CLOUDFLARE_API_TOKEN
  process.env.CLOUDFLARE_ACCOUNT_ID = '0'.repeat(32)
  process.env.CLOUDFLARE_API_TOKEN = 'local-only'
  t.after(() => {
    if (account === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID
    else process.env.CLOUDFLARE_ACCOUNT_ID = account
    if (token === undefined) delete process.env.CLOUDFLARE_API_TOKEN
    else process.env.CLOUDFLARE_API_TOKEN = token
  })
  let requests = 0
  t.mock.method(globalThis, 'fetch', async () => {
    requests++
    return Response.json({ success: true, result: [{ success: true, results: [], meta: { rows_written: 1 } }] })
  })
  const read = remoteReader()
  for (const sql of ['SELECT 1; DELETE FROM reports', 'SELECT * FROM reports', 'PRAGMA user_version=1',
    'INSERT INTO reports DEFAULT VALUES', 'DROP TABLE reports', 'ALTER TABLE reports ADD COLUMN x', 'UPDATE reports SET year=2000']) {
    await assert.rejects(read(sql))
  }
  assert.equal(requests, 0)
  let writes = 0
  await assert.rejects(guardedMigration(read, () => writes++, true))
  assert.equal(requests, 1)
  assert.equal(writes, 0)
})

test('the release gate checks the deployed schema, identity, journal and data before publishing once', async (t) => {
  const db = await history(8, 'varied')
  t.after(() => db.close())
  upgrade(db, 4, 6)
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
  let published = 0
  const release = (fault = '') => guardedDeployment({
    checkTarget() {
      if (fault === 'wrongAccount') verifyTarget('0'.repeat(32), config)
      if (fault === 'wrongWorker') verifyTarget('0'.repeat(32), { ...config, name: 'test' })
      if (fault === 'wrongDB') verifyTarget('0'.repeat(32), { ...config, d1_databases: [{ binding: 'WRAPPED_DB', database_id: 'test' }] })
    },
    verifyBuild() {
      if (fault === 'build') throw Error('failed build')
      return 'verified'
    },
    read: fault === 'offline' ? () => { throw Error('offline') } : connect(db),
    publish(artifact: string) { assert.equal(artifact, 'verified'); published++ },
  }, () => {})
  await assert.rejects(release(), /MIGRATION_REQUIRED/)
  db.exec('BEGIN')
  db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(migrations[6].name)
  await assert.rejects(release(), /SCHEMA_MISMATCH/)
  db.exec('ROLLBACK')
  upgrade(db, 6, 7)
  await assert.rejects(readiness(connect(db), () => {}), /MIGRATION_REQUIRED/)
  await assert.rejects(release(), /MIGRATION_REQUIRED/)
  upgrade(db, 7, migrations.length)
  for (const failure of ['wrongAccount', 'wrongDB', 'wrongWorker', 'offline', 'build']) await assert.rejects(release(failure))
  for (const damage of [
    'DROP TRIGGER freeze_account_reports',
    'DROP INDEX account_deletions_due',
    'DROP TRIGGER fence_reports_insert',
    'DROP TABLE home_control',
    'DROP INDEX reports_delete_due',
    'DROP TRIGGER freeze_deleting_report',
    'DROP INDEX tasks_active_report_agent',
    "UPDATE d1_migrations SET name='unknown.sql' WHERE id=3",
    'DELETE FROM d1_migrations WHERE id=2',
    "UPDATE report_submissions SET report_json='{}' WHERE version=11",
    "UPDATE reports SET latest_task_id='missing' WHERE rowid=1",
  ]) {
    db.exec('BEGIN')
    db.exec(damage)
    await assert.rejects(release())
    db.exec('ROLLBACK')
  }
  assert.equal(published, 0)
  await release()
  assert.equal(published, 1)
})

test('latest attempts follow intent order and ownership through rollout and paged deletion', async (t) => {
  const old = new DatabaseSync(':memory:')
  old.exec('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY,name TEXT UNIQUE)')
  t.after(() => old.close())
  for (let i = 0; i < migrations.length; i++) {
    upgrade(old, i, i + 1)
    assert.deepEqual((await preflight(connect(old))).errors, {})
  }
  const db = await history(8, 'varied')
  t.after(() => db.close())
  upgrade(db, 4, 6)
  const read = connect(db)
  const ok = async () => assert.deepEqual((await preflight(read)).errors, {})
  await ok()
  let calls = 0
  await preflight((sql: string, args: number[]) => {
    if (sql.includes('r.latest_task_id')) {
      calls++
      const plan = read('EXPLAIN QUERY PLAN ' + sql).map(r => r.detail).join(' ')
      assert.match(plan, /tasks_report_created/)
      assert.match(plan, /report_intents_task_id_unique/)
    }
    return read(sql, args)
  })
  assert.equal(calls, 1)
  db.exec('PRAGMA foreign_keys=OFF')
  for (const damage of [
    "UPDATE reports SET latest_task_id='missing' WHERE rowid=1",
    'UPDATE reports SET latest_task_id=NULL WHERE rowid=1',
    'UPDATE reports SET latest_task_id=(SELECT latest_task_id FROM reports WHERE rowid=2) WHERE rowid=1',
    'UPDATE reports SET latest_task_id=(SELECT task_id FROM report_submissions WHERE version=11) WHERE rowid=1',
    ...["clerk_user_id='another'", 'year=2025', "agent='grok'"].map(set =>
      `DROP TRIGGER immutable_task_scope; UPDATE report_tasks SET ${set} WHERE id=(SELECT latest_task_id FROM reports WHERE rowid=1)`),
  ]) {
    db.exec('BEGIN')
    db.exec(damage)
    assert.ok((await preflight(read)).errors.latestTask)
    let writes = 0
    await assert.rejects(guardedMigration(read, () => writes++, true, () => {}))
    assert.equal(writes, 0)
    db.exec('ROLLBACK')
  }
  db.exec("PRAGMA foreign_keys=ON; UPDATE report_tasks SET status='failed' WHERE status='queued'")
  await ok()
  db.exec("UPDATE report_tasks SET status='expired' WHERE status='failed'")
  await ok()
  db.exec("UPDATE reports SET latest_task_id=NULL,current_version=NULL,status='draft',deleting=1 WHERE rowid=1")
  await ok()
  upgrade(db, 6, 7)
  await assert.rejects(readiness(connect(db), () => {}), /MIGRATION_REQUIRED/)
  upgrade(db, 7, migrations.length)
  await readiness(read, () => {})
})

test('read-only rollback CLI requires a verified active fence even with a freeze declaration', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'wrapped-rollback-'))
  const file = join(dir, 'sample.db')
  const seed = await history(8, 'varied')
  upgrade(seed, 4, migrations.length)
  seed.prepare('VACUUM INTO ?').run(file)
  seed.close()
  const db = new DatabaseSync(file)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const check = () => spawnSync(process.execPath, ['scripts/home/migrate.mjs', '--rollback-check', '--local', file], {
    encoding: 'utf8', env: { WRAPPED_WRITES_FROZEN: 'confirmed' },
  })
  const open = check()
  assert.equal(open.status, 1)
  assert.match(open.stderr, /WRITE_FENCE_REQUIRED/)
  db.exec('UPDATE home_control SET writes_blocked=1 WHERE id=1 AND writes_blocked=0')
  const locked = check()
  assert.equal(locked.status, 0)
  assert.match(locked.stdout, /DATABASE_READY_WRITES_BLOCKED/)
  await readiness(connect(db), () => {})
  assert.equal(db.prepare('SELECT writes_blocked FROM home_control').get()!.writes_blocked, 1)
  db.exec('DROP TRIGGER fence_reports_insert')
  const broken = check()
  assert.equal(broken.status, 1)
  assert.match(broken.stderr, /SCHEMA_MISMATCH/)
})

test('maintenance publish requires the actual D1 fence and leaves it set through smoke', async (t) => {
  const { changeFence } = await import('./home/maintenance.mjs')
  const db = await history(8, 'varied')
  t.after(() => db.close())
  const read = connect(db)
  const quiet = () => {}
  let published = 0
  const release = (maintenance = true) => guardedDeployment({
    maintenance, checkTarget: quiet, read, verifyBuild: () => 'same-package',
    publish: (file: string) => { assert.equal(file, 'same-package'); published++ },
  }, quiet)
  const write = ({ sql, params }: { sql: string, params: number[] }) => [
    { success: true, meta: { changes: 1 }, results: read(sql, params) },
  ]
  upgrade(db, 4, 6)
  await assert.rejects(release(), /MIGRATION_REQUIRED/)
  upgrade(db, 6, 7)
  await assert.rejects(release(), /MIGRATION_REQUIRED/)
  upgrade(db, 7, migrations.length)
  await assert.rejects(release(), /WRITE_FENCE_REQUIRED/)
  await changeFence('lock', read, quiet, write, quiet)
  await assert.rejects(release(false), /Maintenance window required/)
  db.exec("BEGIN; DROP TRIGGER fence_reports_update")
  await assert.rejects(release(), /SCHEMA_MISMATCH/)
  db.exec('ROLLBACK')
  assert.equal(published, 0)
  await release()
  assert.equal(published, 1)
  await assert.rejects(changeFence('unlock', read, () => { throw Error('wrong version') }, write, quiet))
  assert.equal(await readiness(read, quiet), true)
  await changeFence('unlock', read, quiet, write, quiet)
  assert.equal(await readiness(read, quiet), false)
})

test('the single Wrapped configuration preserves scheduling for online releases only', () => {
  assert.deepEqual(readdirSync('.').filter(file => /^wrangler(?:\..+)?\.(jsonc?|toml)$/.test(file)), ['wrangler.jsonc'])
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
  assert.equal(scripts.deploy, 'node scripts/home/check-release.mjs --deploy')
  assert.equal(scripts['deploy:check'], 'node scripts/home/check-release.mjs')
  assert.equal(scripts['deploy:maintenance'], 'node scripts/home/check-release.mjs --maintenance')
  assert.equal(config.name, 'codetoken-wrapped')
  assert.equal(config.main, './scripts/home/worker.ts')
  assert.equal(config.assets.directory, './dist/home')
  assert.equal(config.keep_vars, true)
  assert.equal(config.d1_databases[0].binding, 'WRAPPED_DB')
  assert.equal(config.d1_databases[0].migrations_dir, 'scripts/home/guarded-migrations')
  const online = packagedConfig(config, false)
  const maintenance = packagedConfig(config, true)
  assert.deepEqual(online.triggers.crons, ['*/10 * * * *'])
  assert.deepEqual(online.queues, config.queues)
  assert.deepEqual(maintenance, { ...online, triggers: { crons: [] } })
})

test('maintenance requires all traffic on the expected version, matching bindings and both paused queues', async () => {
  const { checkOnline, verifyPaused } = await import('./home/maintenance.mjs')
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'))
  const queues = config.queues.consumers.map(({ queue }: { queue: string }, i: number) => ({
    queue_name: queue, queue_id: String(i).repeat(32), settings: { delivery_paused: true }, consumers: [{ script: config.name }],
  }))
  const schedules: { cron: string }[] = []
  const get = (path: string) => {
    if (path.endsWith('/deployments')) return { deployments: [{ versions: [{ version_id: 'v2', percentage: 100 }] }] }
    if (path.endsWith('/settings')) return { bindings: [
      { type: 'd1', name: 'WRAPPED_DB', id: config.d1_databases[0].database_id },
      { type: 'queue', name: 'REPORT_QUEUE', queue_name: queues[0].queue_name },
    ] }
    if (path.endsWith('/schedules')) return { schedules }
    if (path.startsWith('/queues?')) return queues
    return queues.find((q: { queue_id: string }) => path.endsWith(q.queue_id))
  }
  await verifyPaused(get, 'v2')
  await assert.rejects(verifyPaused(get, 'old'))
  for (const q of queues) {
    q.settings.delivery_paused = false
    await assert.rejects(verifyPaused(get, 'v2'))
    q.settings.delivery_paused = true
  }
  await assert.rejects(checkOnline(undefined, get), /Unexpected schedule/)
  schedules.push({ cron: '*/10 * * * *' })
  await assert.rejects(verifyPaused(get, 'v2'))
  await assert.rejects(checkOnline(undefined, get), /Unexpected queue state/)
  for (const q of queues) q.settings.delivery_paused = false
  assert.equal(await checkOnline(undefined, get), 'v2')
  await assert.rejects(checkOnline('old', get), /Unexpected traffic/)
  queues[1].settings.delivery_paused = true
  await assert.rejects(checkOnline('v2', get), /Unexpected queue state/)
})
