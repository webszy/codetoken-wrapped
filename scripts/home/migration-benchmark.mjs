import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { preflight } from './preflight.mjs'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { sha256 } from './credential.ts'
import { sample } from './synthetic-letters.ts'
import { synthetic } from './synthetic.ts'
import { indexedBackfill } from './migrate.mjs'

export const migrations = JSON.parse(readFileSync('scripts/home/drizzle/meta/_journal.json')).entries.map(({ tag }) =>
  ({ name: tag + '.sql', sql: readFileSync('scripts/home/drizzle/' + tag + '.sql', 'utf8') }))
const tables = ['reports', 'report_tasks', 'report_intents', 'report_submissions', 'letter_tasks', 'report_letters']

// Deterministic UUID-shaped identifiers make both runs byte-for-byte comparable.
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const multiple = (mixed, i) => mixed === 'varied' ? i % 4 < 2 : mixed
export async function history(size, mixed = false) {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY,name TEXT UNIQUE)')
  for (const { name, sql } of migrations.slice(0, 4)) {
    db.exec(sql)
    db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(name)
  }
  const bodies = [1, 2].map(n => JSON.stringify(synthetic(n, 2, false, 1)))
  const digests = await Promise.all(bodies.map(sha256))
  const letter = sample('codex')
  const letterDigest = await sha256(JSON.stringify(letter))
  const insert = sql => db.prepare('INSERT INTO ' + sql)
  const report = insert('reports(id,share_id,clerk_user_id,year,created_at,updated_at) VALUES (?,?,?,2026,0,0)')
  const task = insert(`report_tasks(id,report_id,clerk_user_id,year,agent,status,expires_at,created_at,updated_at)
    VALUES (?,?,?,2026,?,?,30,0,0)`)
  const submission = insert(`report_submissions(version,task_id,message_id,digest,receipt_hash,submitted_at,dispatch_until,report_json)
    VALUES (?,?,?,?,?,10,10,?)`)
  const pointer = db.prepare("UPDATE reports SET current_version=?,status='ready' WHERE id=?")
  const mail = insert(`letter_tasks(id,report_id,year,version,agent,clerk_user_id,status,token_hash,expires_at,
    message_id,digest,submitted_at,dispatch_until,created_at,updated_at)
    VALUES (?,?,2026,?,'codex',?,?,?,30,?,?,10,10,0,0)`)
  const saved = insert("report_letters VALUES (?,?,?,2026,?,'codex',?,?,?,'received',0,0)")
  db.exec('BEGIN')
  for (let i = 1; i <= size; i++) {
    const r = id(i)
    const owner = 'fixture' + i
    report.run(r, id(100000 + i), owner)
    const multi = multiple(mixed, i)
    for (let j = 0; j < (multi ? 3 : 1); j++) {
      const v = i * 10 + j + 1
      const t = id(200000 + v)
      const all = multi && i % 2 === 0 && j === 1
      const pending = j === 2
      task.run(t, r, owner, all ? 'all' : 'codex', pending ? 'queued' : 'ready')
      submission.run(v, t, id(300000 + v), digests[Number(all)], 'a'.repeat(64), pending ? null : bodies[Number(all)])
      if (pending) continue
      pointer.run(v, r)
      if (!multi) continue
      const l = id(400000 + v)
      mail.run(l, r, v, owner, j ? 'queued' : 'received', 'b'.repeat(64), id(500000 + v), letterDigest)
      if (!j) saved.run(id(600000 + v), l, r, v, letter.retrospective, letter.outlook, letter.language)
    }
  }
  db.exec('COMMIT')
  return db
}

// Include every original column, including raw JSON, receipts, pointers and in-flight
// reservations. Hash incrementally so the 10k sample never builds a full JSON dump.
export function snapshotReader(db) {
  const projections = tables.map(table => {
    const cols = db.prepare('PRAGMA table_info(' + table + ')').all().map(c => c.name)
    return [table, 'SELECT ' + cols.join(',') + ' FROM ' + table + ' ORDER BY rowid']
  })
  return () => Object.fromEntries(projections.map(([table, query]) => {
    const digest = createHash('sha256')
    let count = 0
    for (const row of db.prepare(query).iterate()) {
      digest.update(JSON.stringify(row)).update('\n')
      count++
    }
    return [table, { count, hash: digest.digest('hex') }]
  }))
}

async function verify(db) {
  db.exec('PRAGMA query_only=ON')
  try {
    const result = await preflight((sql, params = []) => db.prepare(sql).all(...params))
    assert.deepEqual(result.errors, {})
    return result
  }
  finally { db.exec('PRAGMA query_only=OFF') }
}

const elapsed = start => +(performance.now() - start).toFixed(2)
export async function benchmark(size, mixed, optimized) {
  const db = await history(size, mixed)
  try {
    const snapshot = snapshotReader(db)
    const before = snapshot()
    const counts = await verify(db)
    const sql = optimized ? indexedBackfill(migrations[4].sql) : migrations[4].sql
    const statements = sql.split('--> statement-breakpoint')
    const scope = statements.find(stmt => stmt.includes('WITH source_product'))
    const link = statements.find(stmt => stmt.includes('UPDATE report_submissions SET report_id='))
    assert.ok(link && scope)
    const plan = plans(db, statements, link, scope)
    if (optimized) {
      assert.ok(plan.scope.some(line => line.includes('submissions_report_version') && line.includes('report_id=?')))
      assert.ok(!plan.scope.includes('SCAN report_submissions'))
    }
    let scopeMs, linkMs
    const start = performance.now()
    db.exec('BEGIN')
    for (const stmt of statements) {
      const t = performance.now()
      db.exec(stmt)
      if (stmt === scope) scopeMs = elapsed(t)
      if (stmt === link) linkMs = elapsed(t)
    }
    db.exec('COMMIT')
    const migration4Ms = elapsed(start)
    db.exec('BEGIN;\n' + migrations[5].sql + '\nCOMMIT;')
    const ms = elapsed(start)
    assert.deepEqual(snapshot(), before)
    assert.deepEqual(await verify(db), counts)
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    const indexes = db.prepare("SELECT name,sql FROM sqlite_master WHERE type='index' ORDER BY name").all()
    for (const name of ['submissions_report_version', 'submissions_local_version', 'reports_owner_year_agent',
      'tasks_active_report_agent', 'letter_tasks_version', 'report_letters_version']) assert.ok(indexes.some(r => r.name === name))
    assert.equal(db.prepare(`SELECT count(*) n FROM report_submissions s JOIN report_tasks t ON t.id=s.task_id
      WHERE t.report_id IS NOT s.report_id OR s.report_version IS NOT s.version`).get().n, 0)
    const classes = db.prepare('SELECT id,agent,legacy_archived,latest_task_id FROM reports ORDER BY id').all()
    for (const [index, r] of classes.entries()) {
      const multi = multiple(mixed, index + 1)
      const archived = multi && index % 2 === 1
      assert.equal(r.id, id(index + 1))
      assert.equal(r.agent, archived ? 'legacy' : 'codex')
      assert.equal(r.legacy_archived, Number(archived))
      assert.equal(r.latest_task_id, id(200000 + (index + 1) * 10 + (multi ? 3 : 1)))
    }
    const legacy = classes.filter(r => r.agent === 'legacy').length
    return { ms, migration4Ms, linkMs, scopeMs, plan, counts, before, codex: size - legacy, legacy, indexes,
      hash: await sha256(JSON.stringify(classes)) }
  }
  finally { db.close() }
}

// Inspect plans at the exact schema boundary, outside the timed migration.
function plans(db, statements, link, scope) {
  const explain = stmt => db.prepare('EXPLAIN QUERY PLAN ' + stmt).all().map(row => row.detail)
  db.exec('BEGIN')
  try {
    let update
    for (const stmt of statements) {
      if (stmt === link) update = explain(stmt)
      if (stmt === scope) return { link: update, scope: explain(stmt) }
      db.exec(stmt)
    }
    throw new Error('Missing attribution statement')
  }
  finally { db.exec('ROLLBACK') }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reference = new Map()
  const timing = ({ ms, migration4Ms, linkMs, scopeMs }) => ({ ms, migration4Ms, linkMs, scopeMs })
  for (const [size, mixed] of [...[100, 500, 1000].flatMap(n => [[n, false], [n, true]]), [10000, 'varied']]) {
    const old = await benchmark(size, mixed, false)
    const next = await benchmark(size, mixed, true)
    for (const [name, plan] of [['original', old.plan], ['indexed', next.plan]]) {
      if (reference.has(name)) assert.deepEqual(plan, reference.get(name))
      else {
        reference.set(name, plan)
        console.log(name, plan.link.join(' | '), '\n' + plan.scope.join('\n'))
      }
    }
    assert.deepEqual(old.before, next.before)
    assert.equal(old.hash, next.hash)
    assert.deepEqual(old.indexes, next.indexes)
    console.log(JSON.stringify({ size, mixed, original: timing(old), indexed: timing(next),
      rows: Object.values(next.before).map(r => r.count), counts: next.counts, codex: next.codex, legacy: next.legacy,
      indexes: next.indexes.length, foreignKeys: 'ok', integrity: 'ok', identical: true }))
  }
}
