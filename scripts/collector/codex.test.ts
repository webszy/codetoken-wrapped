import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { assertUniqueLocalUsage } from '../../shared/wrapped/local.ts'
import { CodexAdapter } from './codex.ts'
import { at, detail, fixture, meta, secret, snapshot, turn, usage } from './testing.ts'

const rollout = '.codex/sessions/2024/11/02/rollout-a.jsonl'

test('Codex empty and not detected differ, custom roots isolate local data', async (t) => {
  const { options, home, file } = await fixture(t)
  const adapter = new CodexAdapter(options)
  assert.equal(await adapter.detect(), false)
  assert.equal((await adapter.collect()).coverage().status, 'not_detected')
  await file('.codex/sessions/rollout-empty.jsonl', [])
  assert.equal((await adapter.collect()).coverage().status, 'no_data')
  await file('custom/archived_sessions/rollout-a.jsonl.zst', [meta('a'), detail('a')])
  const custom = new CodexAdapter({ ...options, env: { CODEX_HOME: join(home, 'custom') } })
  assert.equal((await custom.collect()).records.length, 1)
})

test('Codex streams both formats, archives and copies without adding cache, reasoning or repeated responses', async (t) => {
  const { options, file } = await fixture(t)
  const rows = [meta('one'), turn('t'), detail('a'), snapshot(1), detail('b'), snapshot(2),
    { type: 'event_msg', payload: { type: 'token_count', info: null } },
    detail('cost', { is_estimate: true }), { type: 'response_item', payload: { text: secret } }]
  const path = await file(rollout, rows)
  await file('.codex/archived_sessions/rollout-copy.jsonl.zst', rows)
  const before = await readFile(path)
  const adapter = new CodexAdapter(options)
  const batch = await adapter.collect()
  assert.equal(batch.records.length, 2)
  assert.deepEqual(batch.records[0]!.tokens, {
    totalTokens: 120, inputTokens: 100, outputTokens: 20,
    cachedReadTokens: 60, cacheCreationTokens: 10, reasoningTokens: 5,
  })
  assert.ok(batch.duplicates >= 2)
  assertUniqueLocalUsage(batch.records)
  assert.deepEqual((await adapter.collect()).records, batch.records)
  assert.deepEqual(await readFile(path), before)
})

test('Codex legacy baseline crosses years, rejects repeated snapshots, estimates and rollbacks', async (t) => {
  const { options, file } = await fixture(t)
  await file(rollout, [meta('s'), turn('one'), snapshot(3, 3, '2025-12-31T18:00:00Z'),
    snapshot(4), snapshot(4), { ...snapshot(7), payload: { ...snapshot(7).payload, estimated: true } },
    turn('two', 'gpt-5-mini'), snapshot(5, 1, '2026-02-01T00:00:00Z'), snapshot(1), snapshot(2)])
  const batch = await new CodexAdapter(options).collect()
  assert.deepEqual(batch.records.map(r => [r.modelId, r.tokens.totalTokens]), [['gpt-5', 120], ['gpt-5-mini', 120]])
  assert.equal(batch.coverage().status, 'partial')
  assert.equal(batch.duplicates, 1)
})

test('Codex mixed turns and response models, invalid splits, true zero and ambiguous overlap', async (t) => {
  const { options, file } = await fixture(t)
  await file(rollout, [meta('s'), turn('legacy'), snapshot(1, 1, '2026-01-01T00:01:00Z'), turn('new'), detail('abc', { model: 'gpt-5.4' }),
    snapshot(2), detail('bad', { usage: { ...usage(), total_tokens: 90 } }),
    detail('zero', { model: secret, usage: { total_tokens: 0 } }),
    { ...snapshot(3), payload: { ...snapshot(3).payload, turn_id: null } }])
  const batch = await new CodexAdapter(options).collect()
  assert.deepEqual(batch.records.map(row => row.modelId), ['gpt-5.4', 'unknown', 'gpt-5'])
  assert.equal(batch.records[1]!.tokens.inputTokens, null)
  assert.equal(batch.records[1]!.tokens.totalTokens, 0)
  assert.ok(batch.problems.has('UNVERIFIED_USAGE'))
})

test('a snapshot at the same instant as a response across a turn transition is ambiguous', async (t) => {
  const { file, options } = await fixture(t)
  await file(rollout, [meta('s'), turn('original'), detail('a'), turn('after'), snapshot(1)])
  const batch = await new CodexAdapter(options).collect()
  assert.equal(batch.records.length, 1)
  assert.equal(batch.records[0]!.source, 'codex_usage_record')
  assert.ok(batch.problems.has('UNRESOLVED_DUPLICATE'))
})

test('out-of-year snapshots retain baselines, copied responses cannot enter two annual reports', async (t) => {
  const { file, options } = await fixture(t)
  const prior = '2025-12-31T22:00:00Z'
  await file(rollout, [meta('s'), turn('old'), snapshot(4, 1, prior), turn('current'), snapshot(5)])
  await file('.codex/archived_sessions/rollout-copy.jsonl', [meta('a'), detail('r', {}, prior), detail('r')])
  const batch = await new CodexAdapter(options).collect()
  assert.equal(batch.records.length, 1)
  assert.equal(batch.records[0]!.tokens.totalTokens, 120)
  assert.ok(batch.problems.has('UNRESOLVED_DUPLICATE'))
  assert.ok(!batch.problems.has('UNVERIFIED_USAGE'))
})

test('Codex fork, resume and child histories use stable responses, never amounts or proximity', async (t) => {
  const { options, file } = await fixture(t)
  await file(rollout, [meta('a'), detail('one'), detail('two')])
  await file('.codex/sessions/rollout-resume.jsonl', [meta('a'), detail('one'), detail('three')])
  await file('.codex/sessions/rollout-fork.jsonl', [meta('fork', { forked_from_id: 'a' }), detail('one'), detail('four')])
  await file('.codex/sessions/rollout-child.jsonl', [meta('child', { parent_thread_id: 'a' }), detail('two'), detail('five')])
  const batch = await new CodexAdapter(options).collect()
  assert.equal(batch.records.length, 5)
  assert.equal(batch.duplicates, 3)
})

test('Codex SQLite home config outranks environment and only the newest version contributes', async (t) => {
  const { options, home, file, threads } = await fixture(t)
  await file('.codex/config.toml', 'sqlite_home = "state"\n[other]\nsqlite_home = "ignored"')
  await threads('.codex/state/state_4.sqlite', ['other', 42])
  const db = await threads('.codex/state/state_12.sqlite', ['a', 1], ['b', 7], ['c', null],
    ['cross', 500, '2025-12-31T23:59:59Z', at])
  const before = await readFile(db)
  await threads('env/state_2.sqlite', ['e', 15])
  await file(rollout, [meta('a'), detail('valid'), '{broken'])
  const adapter = new CodexAdapter({ ...options, env: { CODEX_SQLITE_HOME: join(home, 'env') } })
  const batch = await adapter.collect()
  assert.deepEqual(batch.records.map(row => row.tokens.totalTokens), [120, 7, null])
  assert.equal(batch.records[1]!.modelId, 'unknown')
  assert.equal(batch.records[1]!.time.precision, 'session')
  assert.equal(batch.records[2]!.kind, 'session_only')
  assert.ok(batch.problems.has('CROSS_YEAR_SESSION'))
  assert.ok(batch.problems.has('PARSE_ERROR'))
  assert.deepEqual(await readFile(db), before)
  await file('.codex/config.toml', '')
  assert.deepEqual((await adapter.collect()).records.map(row => row.tokens.totalTokens), [120, 15])
})

test('Codex bad database, oversized line and symlinks cannot suppress unrelated valid history', async (t) => {
  const { home, options, file } = await fixture(t)
  await file(rollout, [meta('s'), 'x'.repeat(8 * 1024 * 1024 + 1), detail('valid')])
  await file('.codex/state_3.sqlite', 'corrupt')
  const outside = await file('other.jsonl', [meta('b'), detail('irrelevant')])
  await symlink(outside, join(home, '.codex/sessions/rollout-escape.jsonl'))
  const batch = await new CodexAdapter(options).collect()
  assert.equal(batch.records.length, 1)
  assert.equal(batch.coverage().status, 'partial')
  assert.equal(batch.coverage().omittedRecords, null)
})

test('Codex uses actual timestamp, zone and cutoff, sanitized debug excludes raw IDs and paths', async (t) => {
  const { options, home, file } = await fixture(t)
  await file(rollout, [meta(secret), detail(secret, {}, '2025-12-31T16:00:00Z'), detail('excluded', {}, at)])
  const batch = await new CodexAdapter({ ...options, timeZone: 'Asia/Shanghai', collectedAt: at }).collect()
  assert.equal(batch.records.length, 1)
  assert.equal(batch.records[0]!.identity.responseId, secret)
  const result = spawnSync(process.execPath, ['scripts/collector/debug.ts', '--root', join(home, '.codex'), '--summary',
    '--timezone', 'Asia/Shanghai', '--year', '2026'], { encoding: 'utf8' })
  assert.equal(result.status, 0)
  assert.equal(JSON.parse(result.stdout).records, 2)
  assert.ok(!result.stdout.includes(secret) && !result.stdout.includes(home))
})

test('a verified cumulative-only delta is usage with unknown request count, resumed turns recover after reset', async (t) => {
  const { options, file } = await fixture(t)
  const cumulative = snapshot(2)
  Reflect.deleteProperty(cumulative.payload.info, 'last_token_usage')
  await file(rollout, [meta('s'), turn('a'), snapshot(1), turn('b'), cumulative,
    snapshot(1), turn('resumed'), snapshot(2)])
  const batch = await new CodexAdapter(options).collect()
  assert.deepEqual(batch.records.map(row => row.modelRequests), [1, null, 1])
  assert.equal(batch.records[1]!.tokens.totalTokens, 120)
  assert.equal(batch.coverage().status, 'partial')
})

test('a writer lock or uncheckpointed WAL never causes a read to repair or ignore a transaction', async (t) => {
  const { DatabaseSync } = await import('node:sqlite')
  const { options, file, threads } = await fixture(t)
  await file(rollout, [meta('s'), detail('response')])
  const path = await threads('.codex/state_12.sqlite', ['a', 42])
  const db = new DatabaseSync(path)
  try {
    db.exec('BEGIN EXCLUSIVE')
    const locked = await new CodexAdapter(options).collect()
    assert.equal(locked.records.length, 1)
    assert.equal(locked.coverage().status, 'partial')
    db.exec('ROLLBACK; PRAGMA journal_mode=WAL; UPDATE threads SET tokens_used=77')
    const wal = await new CodexAdapter(options).collect()
    assert.deepEqual(wal.records.map(row => row.tokens.totalTokens), [120, 77])
  }
  finally { db.close() }
})
