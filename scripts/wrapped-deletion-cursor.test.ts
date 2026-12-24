import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { resumeDeletions } from './home/report-deletion.ts'
import { fixture } from './home/test-fixture.ts'

async function stalled(t: TestContext, bad: number, healthy = 1) {
  const { sql, env: { WRAPPED_DB: db } } = await fixture(t)
  const insert = sql.prepare(`INSERT INTO reports(id,share_id,clerk_user_id,year,created_at,updated_at,
    deleting,delete_started,delete_due) VALUES (?,?,?,2026,0,0,1,90,100)`)
  for (let i = 0; i < bad + healthy; i++) {
    const key = String(i).padStart(4, '0')
    insert.run(key, key, key)
  }
  sql.exec(`CREATE TRIGGER fault BEFORE UPDATE ON reports WHEN OLD.deleting=1 AND CAST(OLD.id AS INTEGER)<${bad}
    BEGIN SELECT RAISE(ABORT,'blocked'); END`)
  const state = () => sql.prepare('SELECT generation,report_id FROM home_control').get()!
  return { db, sql, state }
}

for (const [bad, slots, runs] of [[10, 144, 72], [90, 1000, 900]] as const) {
  test(`periodic missed Cron slots cannot starve the survivor behind ${bad} double failures`, async (t) => {
    const { db, sql } = await stalled(t, bad)
    let statements = 0
    let attempts = 0
    let pages = 0
    let rounds = 0
    const counted = {
      ...db,
      prepare(query: string) {
        statements++
        if (query.startsWith('DELETE FROM reports')) pages++
        return db.prepare(query)
      },
    }
    for (let slot = 1; slot <= slots; slot++) {
      if (bad === 10 ? slot % 2 === 1 : slot % 10 === 9) continue
      const r = await resumeDeletions(counted, slot * 600)
      rounds++
      attempts += r.attempts
      assert.ok(r.attempts <= 20 && r.claimed <= 5)
      assert.equal(r.scheduleFailures, r.claimFailures)
      assert.equal(r.completed, Number(rounds === bad / 10))
      if (r.completed) {
        assert.equal(slot, bad === 10 ? 2 : 10)
        t.diagnostic(JSON.stringify({ slot, rounds, attempts, statements, pages }))
      }
    }
    assert.equal(rounds, runs)
    assert.equal(pages, 1)
    t.diagnostic(JSON.stringify({ rounds, attempts, statements, pages }))
    sql.exec('DROP TRIGGER fault')
    for (let i = 1; i <= bad / 5; i++) {
      const r = await resumeDeletions(db, (slots + i) * 600)
      assert.equal(r.completed, 5)
      assert.equal(r.pending, bad - 5 * i)
    }
    assert.equal(sql.prepare('SELECT count(*) n FROM retired_report_ids').get()!.n, bad + 1)
    assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])
  })
}

test('irregular gaps and fresh Worker modules resume the persisted key, including after removal and wrap', async (t) => {
  const { db, sql, state } = await stalled(t, 90, 2)
  sql.exec("UPDATE reports SET delete_due=999999 WHERE id='0090'")
  let now = 0
  let seed = 87
  for (let i = 1; i <= 9; i++) {
    seed = (seed * 16807) % 2147483647
    now += (1 + seed % 20) * 600
    const fresh = await import(new URL('./home/report-deletion.ts?restart=' + i, import.meta.url).href)
    const r = await fresh.resumeDeletions(db, now)
    assert.equal(r.completed, Number(i === 9))
    assert.equal(state().generation, i)
    if (i === 1) {
      assert.equal(state().report_id, '0019')
      sql.exec("DELETE FROM reports WHERE id='0019'")
    }
  }
  assert.equal(state().report_id, '')
  sql.exec(`UPDATE reports SET delete_due=99 WHERE id='0090';
    INSERT INTO reports(id,share_id,clerk_user_id,year,created_at,updated_at,deleting,delete_started,delete_due)
    VALUES ('1000','1000','1000',2026,0,0,1,90,100)`)
  assert.equal((await resumeDeletions(db, now + 600)).completed, 1)
  for (let i = 2; i <= 9; i++) await resumeDeletions(db, now + 600 * i)
  assert.equal(sql.prepare("SELECT count(*) n FROM reports WHERE id IN ('0090','1000')").get()!.n, 0)
})

test('a delayed cursor update cannot overwrite a newer generation or skip an unclaimed page', async (t) => {
  const { db, state, sql } = await stalled(t, 20, 6)
  const entered = Promise.withResolvers<boolean>()
  const release = Promise.withResolvers<boolean>()
  const slow = {
    ...db,
    prepare(query: string) {
      const stmt = db.prepare(query)
      if (!query.startsWith('UPDATE home_control')) return stmt
      return {
        bind(...args: unknown[]) {
          const bound = stmt.bind(...args)
          return {
            async first() {
              entered.resolve(true)
              await release.promise
              return bound.first()
            },
          }
        },
      }
    },
  } as D1Database
  const delayed = resumeDeletions(slow, 600)
  await entered.promise
  await resumeDeletions(db, 600)
  assert.equal((await resumeDeletions(db, 600)).completed, 5)
  assert.equal(state().report_id, '0024')
  const saved = state()
  release.resolve(true)
  await delayed
  assert.deepEqual(state(), saved)
  const both = await Promise.all([resumeDeletions(db, 600), resumeDeletions(db, 600)])
  assert.equal(both[0].completed + both[1].completed, 1)
  assert.equal(state().report_id, '')
  assert.equal(sql.prepare('SELECT count(*) n FROM retired_report_ids').get()!.n, 6)
})

test('cursor persistence failure is visible and the next healthy round can resume', async (t) => {
  const { db, state, sql } = await stalled(t, 20)
  sql.exec("CREATE TRIGGER unavailable BEFORE UPDATE ON home_control BEGIN SELECT RAISE(ABORT,'offline'); END")
  await assert.rejects(resumeDeletions(db, 600), /DELETE_CURSOR_UNAVAILABLE/)
  assert.equal(state().generation, 0)
  sql.exec('DROP TRIGGER unavailable')
  await resumeDeletions(db, 1200)
  assert.equal((await resumeDeletions(db, 1800)).completed, 1)
})
