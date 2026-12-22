// Only synthetic, temporary test inputs. This module must never enter the bundle.
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { TestContext } from 'node:test'
import { zstdCompressSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'

export const at = '2026-01-01T01:00:00.000Z'
export const cutoff = '2027-02-01T00:00:00.000Z'
export const secret = 'PRIVATE-SYNTHETIC-MARKER'
export async function fixture(t: TestContext) {
  const home = await mkdtemp(join(await realpath(tmpdir()), 'wrapped-test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const options = { home, year: 2026, timeZone: 'UTC', collectedAt: cutoff }
  async function file(name: string, contents: unknown[] | string) {
    const path = join(home, name)
    await mkdir(dirname(path), { recursive: true })
    const text = typeof contents === 'string' ? contents
      : contents.map(value => typeof value === 'string' ? value : JSON.stringify(value)).join('\n')
    await writeFile(path, name.endsWith('.zst') ? zstdCompressSync(text) : text)
    return path
  }
  async function threads(name: string, ...rows: [string, number | null, string?, string?][]) {
    const path = join(home, name)
    await mkdir(dirname(path), { recursive: true })
    const db = new DatabaseSync(path)
    db.exec('CREATE TABLE threads(id TEXT PRIMARY KEY,tokens_used INTEGER,created_at INTEGER,updated_at INTEGER,model TEXT,rollout_path TEXT)')
    const insert = db.prepare('INSERT INTO threads VALUES(?,?,?,?,?,?)')
    for (const [id, total, start = at, end = at] of rows) {
      insert.run(id, total, Date.parse(start) / 1000, Date.parse(end) / 1000, secret, secret)
    }
    db.close()
    return path
  }
  return { home, options, file, threads }
}

export const meta = (id: string, extra = {}) => ({ type: 'session_meta', payload: { id, ...extra } })
export const turn = (turn_id: string, model = 'gpt-5') => ({ type: 'turn_context', payload: { turn_id, model } })
export const usage = (n = 1) => ({
  input_tokens: 100 * n, output_tokens: 20 * n, total_tokens: 120 * n,
  cached_input_tokens: 60 * n, cache_write_input_tokens: 10 * n, reasoning_output_tokens: 5 * n,
})
export const detail = (response_id: string, extra = {}, timestamp = at) => ({
  timestamp, type: 'token_usage_record', payload: { response_id, usage: usage(), ...extra },
})
export const snapshot = (total: number, last = 1, timestamp = at) => ({
  timestamp, type: 'event_msg', payload: { type: 'token_count', info: {
    total_token_usage: usage(total), last_token_usage: usage(last),
  } },
})
