import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { normalizeTokenMetrics } from '../../shared/wrapped/accounting.ts'
import { columns, entries, readonlyDatabase, stat } from './files.ts'
import { epoch, id, identity, LocalAdapter, rootFor } from './local.ts'
import type { Collection, Options } from './local.ts'

// Ephemeral evidence for cross-endpoint cleaning only. Neither response IDs
// nor out-of-window observations may enter the report.
export const antigravityEvidence = new WeakMap<Collection, {
  corroborated: Set<string>
  excluded: Set<string>
}>()

// Read only selected fields at fixed depths. Never decode conversation payloads.
const maxBlob = 1024 * 1024
function fields(bytes: unknown, wanted: number[]) {
  if (!(bytes instanceof Uint8Array) || bytes.length > maxBlob) throw new Error('BAD_BLOB')
  const data = bytes
  let offset = 0
  const values = new Map<number, Uint8Array | bigint>()
  function varint() {
    let n = 0n
    for (let i = 0; i < 10; i++) {
      const b = data[offset++]
      if (b === undefined || (i === 9 && b > 1)) throw new Error('BAD_VARINT')
      n |= BigInt(b & 127) << BigInt(i * 7)
      if (b < 128) return n
    }
    throw new Error('BAD_VARINT')
  }
  let count = 0
  while (offset < data.length) {
    const tag = Number(varint())
    const key = Math.floor(tag / 8)
    const wire = tag % 8
    if (!key || tag > 0xffffffff || ++count > 8192) throw new Error('BAD_TAG')
    let value
    if (wire === 0) value = varint()
    else {
      const length = wire === 1 ? 8 : wire === 5 ? 4 : wire === 2 ? Number(varint()) : -1
      if (length < 0 || length > data.length - offset) throw new Error('BAD_LENGTH')
      value = data.subarray(offset, offset + length)
      offset += length
    }
    if (!wanted.includes(key)) continue
    if (values.has(key) || (wire !== 0 && wire !== 2)) throw new Error('AMBIGUOUS_FIELD')
    values.set(key, value)
  }
  return {
    bytes: (key: number) => values.get(key),
    number(key: number) {
      const v = values.get(key)
      if (v === undefined) return null
      if (typeof v !== 'bigint' || v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('BAD_COUNT')
      return Number(v)
    },
    string(key: number) {
      const v = values.get(key)
      return v instanceof Uint8Array && v.length <= 512 ? id(new TextDecoder('utf-8', { fatal: true }).decode(v)) : null
    },
  }
}

function stamp(data: unknown) {
  if (!data) return null
  const t = fields(data, [1, 2])
  const sec = t.number(1)
  const nanos = t.number(2) ?? 0
  if (!sec || nanos >= 1e9) return null
  return epoch(sec * 1000 + Math.floor(nanos / 1e6), true)
}

function stepTimes(db: DatabaseSync, batch: Collection) {
  const times = new Map<string, string | null>()
  const cols = columns(db, 'steps')
  if (!cols.has('step_type') || !cols.has('metadata')) return times
  for (const row of db.prepare('SELECT CASE WHEN length(metadata) <= ? THEN metadata END AS m FROM steps WHERE step_type=15').iterate(maxBlob)) {
    try {
      const meta = fields(row.m, [1, 9, 20])
      const at = stamp(meta.bytes(1))
      const key = meta.bytes(9) && fields(meta.bytes(9), [11]).string(11)
      const index = meta.bytes(20) ? fields(meta.bytes(20), [3]).number(3) : null
      if (!at) continue
      for (const name of [key ? 'r:' + key : null, index !== null ? 'i:' + index : null]) {
        if (name) times.set(name, times.has(name) && times.get(name) !== at ? null : at)
      }
    }
    catch { batch.skip('PARSE_ERROR') }
  }
  return times
}

function generation(data: unknown) {
  const chat = fields(fields(data, [1]).bytes(1), [4, 9, 19])
  const usage = fields(chat.bytes(4), [2, 3, 4, 5, 9, 10, 11])
  const response = usage.string(11)
  const output = usage.number(3)
  const reasoning = usage.number(9)
  const visible = usage.number(10)
  if (!response || output === null || (reasoning === null && visible === null)
    || (reasoning ?? 0) + (visible ?? 0) !== output) throw new Error('UNKNOWN_LAYOUT')
  const tokens = normalizeTokenMetrics({
    reportedInput: usage.number(2), reportedOutput: output, reportedTotal: null,
    cachedRead: usage.number(5), cacheCreation: usage.number(4), reasoning,
  }, { cachedRead: 'separate', cacheCreation: 'separate', reasoning: 'included' })
  const old = chat.bytes(9)
  const at = old ? stamp(fields(old, [4]).bytes(4)) : null
  return { response, tokens, at, model: chat.string(19) }
}

export class AntigravityAdapter extends LocalAdapter {
  readonly agentId: 'antigravity-cli' | 'antigravity-ide'
  override readonly version = '1.0.1'
  constructor(agentId: 'antigravity-cli' | 'antigravity-ide', options: Options = {}) {
    super(options)
    this.agentId = agentId
  }

  async roots() {
    const base = rootFor(this.options, 'GEMINI_HOME', '.gemini')
    const names = this.agentId === 'antigravity-cli' ? ['antigravity-cli'] : ['antigravity', 'antigravity-ide']
    const roots: string[] = []
    if (!(await stat(base))?.isDirectory()) return roots
    for (const name of names) {
      const folder = join(base, name)
      if ((await stat(folder))?.isDirectory()) roots.push(join(folder, 'conversations'))
    }
    return roots
  }

  async detect() {
    return (await this.roots()).length > 0
  }

  protected async scan(batch: Collection) {
    const source = this.agentId === 'antigravity-cli' ? 'antigravity_cli_sqlite' : 'antigravity_ide_local'
    const seen = new Map<string, ReturnType<typeof generation> & { session: string, at: string }>()
    const corroborated = new Set<string>()
    const excluded = new Set<string>()
    antigravityEvidence.set(batch, { corroborated, excluded })
    for (const root of await this.roots()) {
      for (const file of await entries(root, batch)) {
        if (!file.isFile()) continue
        if (file.name.endsWith('.pb')) {
          batch.skip('UNSUPPORTED_LOG_FORMAT', true)
          continue
        }
        if (!/^[\w-]+\.(db|sqlite)$/.test(file.name)) continue
        batch.sources.add(source)
        try {
          await readonlyDatabase(join(root, file.name), (db) => {
            const cols = columns(db, 'gen_metadata')
            if (!cols.has('idx') || !cols.has('data')) return batch.skip('UNSUPPORTED_LOG_FORMAT', true)
            const steps = stepTimes(db, batch)
            batch.sessions.add(file.name)
            const rows = db.prepare('SELECT idx, CASE WHEN length(data) <= ? THEN data END AS data FROM gen_metadata ORDER BY idx')
            for (const row of rows.iterate(maxBlob)) {
              try {
                const { response, tokens, at, model } = generation(row.data)
                const key = 'r:' + response
                const eventTime = at ?? (steps.has(key) ? steps.get(key) : steps.get('i:' + row.idx))
                // An index fallback by itself cannot corroborate a disputed time.
                if (at && steps.get(key) === at) corroborated.add(response)
                if (!eventTime) {
                  batch.skip('MISSING_TIMESTAMP')
                  continue
                }
                const previous = seen.get(response)
                if (!previous) seen.set(response, { session: file.name, at: eventTime, model, tokens, response })
                else if (previous.session === file.name && previous.at === eventTime && JSON.stringify(previous.tokens) === JSON.stringify(tokens)) {
                  batch.duplicates++
                  if (previous.model !== model) previous.model = null
                }
                else excluded.add(response)
              }
              catch { batch.skip('UNSUPPORTED_LOG_FORMAT') }
            }
          })
        }
        catch { batch.skip('PARSE_ERROR', true) }
      }
    }
    for (const { session, at, model, tokens, response } of seen.values()) {
      if (excluded.has(response)) batch.skip('UNRESOLVED_DUPLICATE')
      else if (at < batch.window.startAt || at >= batch.window.endAt) excluded.add(response)
      else batch.response(source, identity(this.agentId, session, { responseId: response }), at, model, tokens)
    }
  }
}
