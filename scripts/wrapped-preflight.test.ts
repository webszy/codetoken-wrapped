import assert from 'node:assert/strict'
import { test } from 'node:test'
import { benchmark, history, migrations, snapshotReader } from './home/migration-benchmark.mjs'
import { guardedMigration } from './home/migrate.mjs'
import { preflight } from './home/preflight.mjs'
import { sha256 } from './home/credential.ts'

test('read-only keyset preflight handles historical All, non-current versions, letters, pending receipts and both schema generations', async (t) => {
  const db = await history(34, true)
  t.after(() => db.close())
  const read = (sql: string, params: number[] = []) => db.prepare(sql).all(...params)
  const apply = (pending: typeof migrations) => {
    for (const { name, sql } of pending) {
      db.exec(sql)
      db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(name)
    }
  }
  const expected = { reports: 34, versions: 68, letters: 34, errors: {} }
  for (const stage of [3, 5, 7]) {
    db.exec('PRAGMA query_only=ON')
    assert.deepEqual(await preflight(read), expected)
    db.exec('PRAGMA query_only=OFF')
    if (stage === 3) apply(migrations.slice(4, 6))
    if (stage === 5) await guardedMigration(read, async (pending: typeof migrations) => {
      assert.deepEqual(pending.map(p => p.name), ['0006_deletion_schedule.sql', '0007_home_control.sql', '0008_letter_visibility.sql', '0009_engagement.sql', '0010_business_analytics.sql', '0011_account_deletions.sql'])
      apply(pending.slice(0, 1))
      db.exec('PRAGMA query_only=ON')
      assert.deepEqual(await preflight(read), expected)
      db.exec('PRAGMA query_only=OFF')
      apply(pending.slice(1))
    }, true, () => {})
  }
  assert.equal(db.prepare('SELECT count(*) n FROM report_letters WHERE is_public=0').get()!.n, 34)
  db.exec('DROP TRIGGER immutable_submission_scope; UPDATE report_submissions SET report_version=NULL WHERE version=11')
  assert.equal((await preflight(read)).errors.version, 1)
})

test('any invalid history stops the actual migration callback without leaking or repairing data', async (t) => {
  const db = await history(6, true)
  t.after(() => db.close())
  const read = (sql: string, params: number[] = []) => db.prepare(sql).all(...params)
  let applied = 0
  const gate = (frozen: boolean, log = (_: string) => {}) => guardedMigration(read, () => { applied++ }, frozen, log)
  await assert.rejects(gate(false))
  for (const [kind, sql] of [
    ['digest', "UPDATE report_submissions SET report_json=json_set(report_json,'$.metadata.generatedAt','2027-01-02T00:00:00.000Z') WHERE version=12"],
    ['json', "UPDATE report_submissions SET report_json='{' WHERE version=11"],
    ['schema', "UPDATE report_submissions SET report_json='{}' WHERE version=11"],
    ['consistency', "UPDATE report_submissions SET report_json=json_set(report_json,'$.activity.activeDays',123) WHERE version=11"],
    ['pointer', 'UPDATE reports SET current_version=11 WHERE current_version=22'],
    ['task', "UPDATE report_tasks SET status='failed' WHERE id=(SELECT task_id FROM report_submissions WHERE version=11)"],
    ['intent', 'DELETE FROM report_intents WHERE sequence=1'],
    ['letterLink', 'UPDATE letter_tasks SET version=22 WHERE version=12'],
    ['letterDigest', "UPDATE report_letters SET outlook='This sentence changed.' WHERE version=11"],
    ['shareId', "UPDATE reports SET share_id='private-marker' WHERE current_version=12"],
    ['duplicateShare', 'DROP INDEX reports_share; UPDATE reports SET share_id=(SELECT share_id FROM reports LIMIT 1)'],
    ['reportId', "INSERT INTO reports(id,share_id,year,clerk_user_id,created_at,updated_at) VALUES ('invalid','bad',2026,'fixture',0,0)"],
  ] as const) {
    db.exec('BEGIN')
    db.exec(sql)
    const before = read('SELECT total_changes() AS n')
    let summary = ''
    await assert.rejects(gate(true, line => { summary = line }))
    assert.ok(JSON.parse(summary).errors[kind] > 0, kind)
    assert.doesNotMatch(summary, /private-marker|fixture|0000-|metadata|ctw1_|sentence/)
    assert.deepEqual(read('SELECT total_changes() AS n'), before)
    assert.equal(applied, 0)
    db.exec('ROLLBACK')
  }
  const { report_json: json } = read('SELECT report_json FROM report_submissions WHERE version=11')[0]!
  db.prepare("UPDATE report_submissions SET digest=? WHERE version=11").run(await sha256(json as string))
  await guardedMigration(read, (pending: typeof migrations) => {
    assert.equal(pending.length, migrations.length - 4)
    assert.deepEqual(pending.map(p => p.name), migrations.slice(4).map(p => p.name))
    assert.ok(pending[0].sql.indexOf('CREATE INDEX submissions_report_version') < pending[0].sql.indexOf('WITH source_product'))
    for (const step of pending) {
      db.exec(step.sql)
      db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(step.name)
    }
  }, true, () => {})
  assert.deepEqual((await preflight(read)).errors, {})
})

test('pending 0004 indexes ownership lookup without changing historical columns, classes, or in-flight slots', async () => {
  const archived = await benchmark(8, 'varied', false)
  const pending = await benchmark(8, 'varied', true)
  assert.deepEqual(pending.plan.link, archived.plan.link)
  assert.ok(archived.plan.scope.includes('SCAN report_submissions'))
  assert.ok(pending.plan.scope.some((line: string) => line.includes('submissions_report_version (report_id=?)')))
  assert.deepEqual(pending.before, archived.before)
  assert.deepEqual(pending.indexes, archived.indexes)
  assert.equal(pending.hash, archived.hash)
  assert.deepEqual(pending.counts, { reports: 8, versions: 12, letters: 4, errors: {} })
  assert.deepEqual([pending.codex, pending.legacy], [6, 2])
  assert.equal(pending.before.report_submissions.count, 16)
  assert.equal(pending.before.letter_tasks.count, 8)
})

test('failure on the final 0004 trigger rolls back indexed attribution, DDL, and the journal', async (t) => {
  const db = await history(8, 'varied')
  t.after(() => db.close())
  db.exec('CREATE TRIGGER immutable_letter_scope BEFORE UPDATE ON letter_tasks BEGIN SELECT 1; END')
  const read = (sql: string, params: number[] = []) => db.prepare(sql).all(...params)
  const snapshot = snapshotReader(db)
  const original = () => [snapshot(), read('SELECT * FROM sqlite_schema ORDER BY name'), read('SELECT * FROM d1_migrations ORDER BY id')]
  const before = original()
  await assert.rejects(guardedMigration(read, ([step]: typeof migrations) => {
    db.exec('BEGIN')
    try {
      db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(step.name)
      db.exec(step.sql)
      db.exec('COMMIT')
    }
    catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }, true, () => {}), /immutable_letter_scope.*already exists/)
  assert.deepEqual(original(), before)
  assert.deepEqual(read('PRAGMA foreign_key_check'), [])
  assert.deepEqual((await preflight(read)).errors, {})
})
