import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { AntigravityAdapter } from './antigravity.ts'
import { at, fixture } from './testing.ts'

function v(n: number): number[] {
  return n < 128 ? [n] : [128 + n % 128, ...v(Math.floor(n / 128))]
}
const num = (key: number, value: number) => [...v(key * 8), ...v(value)]
const msg = (key: number, ...parts: number[][]) => [...v(key * 8 + 2), ...v(parts.flat().length), ...parts.flat()]
const str = (key: number, value: string) => msg(key, [...Buffer.from(value)])
const stamp = num(1, Date.parse(at) / 1000)
test('Antigravity synthetic SQLite reads old generation time and steps response association, rejects corrupt blobs', async (t) => {
  const { file, options } = await fixture(t)
  for (const folder of ['antigravity-cli', 'antigravity']) {
    const db = new DatabaseSync(await file('.gemini/' + folder + '/conversations/test.db', ''))
    db.exec('CREATE TABLE gen_metadata(idx INTEGER, data BLOB);CREATE TABLE steps(step_type INTEGER,metadata BLOB)')
    const usage = (key: string) => msg(4, num(1, 1234), num(2, 10), num(3, 20), num(4, 30), num(5, 60), num(9, 5), num(10, 15), str(11, key))
    const insert = db.prepare('INSERT INTO gen_metadata VALUES(?,?)')
    insert.run(0, Buffer.from(msg(1, usage('one'), msg(9, msg(4, stamp)), str(19, 'gemini-2.5-pro'))))
    insert.run(1, Buffer.from(msg(1, usage('two'))))
    insert.run(2, Buffer.from(msg(1, usage('missing-time'))))
    insert.run(3, Buffer.from([10, 255, 255]))
    db.prepare('INSERT INTO steps VALUES(15,?)').run(Buffer.from([...msg(1, stamp), ...msg(9, str(11, 'two'))]))
    db.close()
  }
  for (const agent of ['antigravity-cli', 'antigravity-ide'] as const) {
    const batch = await new AntigravityAdapter(agent, options).collect()
    assert.equal(batch.records.length, 2)
    assert.equal(batch.records[0]!.tokens.totalTokens, 120)
    assert.equal(batch.records[0]!.modelId, 'gemini-2.5-pro')
    assert.equal(batch.records[1]!.modelId, 'unknown')
    assert.ok(batch.problems.has('MISSING_TIMESTAMP'))
    assert.ok(batch.problems.has('UNSUPPORTED_LOG_FORMAT'))
  }
})
test('Antigravity opaque IDE histories are unsupported, CLI remains undetected', async (t) => {
  const { options, file } = await fixture(t)
  await file('.gemini/antigravity-ide/conversations/unknown.pb', 'unreadable')
  assert.equal((await new AntigravityAdapter('antigravity-ide', options).collect()).coverage().status, 'unsupported')
  assert.equal(await new AntigravityAdapter('antigravity-cli', options).detect(), false)
})

test('Antigravity conflicting response copies are isolated regardless of database order', async (t) => {
  const { options, file } = await fixture(t)
  const db = new DatabaseSync(await file('.gemini/antigravity-cli/conversations/test.db', ''))
  db.exec('CREATE TABLE gen_metadata(idx INTEGER, data BLOB)')
  const insert = db.prepare('INSERT INTO gen_metadata VALUES(?,?)')
  for (const [index, response] of ['same', 'same', 'verified'].entries()) {
    const usage = msg(4, num(2, index), num(3, 20), num(4, 0), num(5, 0), num(10, 20), str(11, response))
    insert.run(index, Buffer.from(msg(1, usage, msg(9, msg(4, stamp)))))
  }
  db.close()
  const batch = await new AntigravityAdapter('antigravity-cli', options).collect()
  assert.equal(batch.records.length, 1)
  assert.equal(batch.records[0]!.tokens.totalTokens, 22)
  assert.ok(batch.problems.has('UNRESOLVED_DUPLICATE'))
})
