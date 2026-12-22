import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { aggregateTokens, normalizeTokenMetrics, validTokenMetrics } from '../../shared/wrapped/accounting.ts'
import { metricKeys, publicModelId } from '../../shared/wrapped/schema.ts'
import type { TokenMetrics } from '../../shared/wrapped/schema.ts'
import { columns, datedRollouts, entries, jsonLines, localPath, object, readonlyDatabase, stat, textFile } from './files.ts'
import type { Fields } from './files.ts'
import type { Collection } from './local.ts'
import { epoch, id, identity, LocalAdapter, rootFor, time } from './local.ts'

interface Observation {
  session: string
  turn: string | null
  response: string | null
  event: string | null
  at: string | null
  model: string | null
  tokens: TokenMetrics
  cumulativeOnly?: boolean
}

interface Thread {
  detailed: Observation[]
  legacy: Observation[]
}

function usage(value: unknown) {
  const row = object(value)
  if (!row) throw new Error('UNVERIFIED_USAGE')
  const count = (key: string) => (row[key] ?? null) as number | null
  const tokens = normalizeTokenMetrics({
    reportedInput: count('input_tokens'), reportedOutput: count('output_tokens'),
    cachedRead: count('cached_input_tokens'), cacheCreation: count('cache_write_input_tokens'),
    reasoning: count('reasoning_output_tokens'), reportedTotal: count('total_tokens'),
  }, { cachedRead: 'included', cacheCreation: 'included', reasoning: 'included' })
  if (tokens.totalTokens === null) throw new Error('UNVERIFIED_USAGE')
  return tokens
}

function difference(current: TokenMetrics, previous: TokenMetrics) {
  const delta = { ...current }
  for (const key of metricKeys) {
    delta[key] = current[key] === null || previous[key] === null ? null : current[key] - previous[key]
  }
  return validTokenMetrics(delta) ? delta : null
}

function consistent(a: TokenMetrics, b: TokenMetrics) {
  return metricKeys.every(k => a[k] === null || b[k] === null || a[k] === b[k])
}

function estimate(p: Fields) {
  return p.is_estimate === true || p.is_estimated === true || p.estimated === true
    || p.source === 'estimate' || p.source === 'context_window' || p.kind === 'estimate'
}

class Rollouts {
  readonly threads = new Map<string, Thread>()
  readonly linked = new Set<string>()
  readonly excluded = new Set<string>()
  readonly outside = new Set<string>()
  readonly batch: Collection

  constructor(batch: Collection) {
    this.batch = batch
  }

  thread(key: string) {
    let thread = this.threads.get(key)
    if (!thread) {
      thread = { detailed: [], legacy: [] }
      this.threads.set(key, thread)
      this.batch.sessions.add(key)
    }
    return thread
  }

  async read(path: string) {
    const batch = this.batch
    this.linked.add(resolve(path).replace(/\.zst$/, ''))
    let session: string | null = null
    let turn: string | null = null
    let model: string | null = null
    let previous: TokenMetrics | undefined
    let inherited = false
    let resetAt: string | null | undefined
    for await (const row of jsonLines(path, batch)) {
      const p = object(row.payload)
      if (!p) continue
      if (row.type === 'session_meta') {
        const next = id(p.id) ?? id(p.thread_id) ?? id(p.session_id)
        if (session !== next) {
          previous = undefined
          turn = null
          model = null
          resetAt = undefined
        }
        session = next
        if (session) {
          this.thread(session)
          inherited = !!(p.forked_from_id || p.parent_thread_id || object(p.source)?.subagent)
          const parent = id(p.forked_from_id) ?? id(p.parent_thread_id)
          if (parent) this.excluded.add(parent)
        }
        continue
      }
      if (row.type === 'turn_context') {
        turn = id(p.turn_id)
        model = id(p.model)
        continue
      }
      const detail = row.type === 'token_usage_record' || (row.type === 'event_msg' && p.type === 'token_usage_record')
      if (!detail && !(row.type === 'event_msg' && p.type === 'token_count')) continue
      const info = object(p.info)
      if (estimate(p) || estimate(info ?? {}) || estimate(object(p.usage ?? p.token_usage) ?? {})
        || estimate(object(info?.last_token_usage) ?? {}) || estimate(object(info?.total_token_usage) ?? {})) continue
      if (!detail && !info) continue // A rate-limit refresh without usage.
      const key = id(p.thread_id) ?? session ?? id(p.session_id)
      if (!key) {
        batch.skip('UNRESOLVED_DUPLICATE')
        continue
      }
      const thread = this.thread(key)
      const response = id(p.response_id)
      const ownTurn = id(p.turn_id) ?? turn
      const meta = {
        session: key, turn: ownTurn, response, at: time(row.timestamp),
        model: id(p.model) ?? (ownTurn === turn ? model : null),
      }
      const inWindow = !meta.at || (meta.at >= batch.window.startAt && meta.at < batch.window.endAt)
      if (!inWindow && response) this.outside.add(response)
      try {
        if (detail) {
          batch.sources.add('codex_usage_record')
          if (!inWindow) continue
          if (!response || p.inherited === true || p.included_in_parent === true) {
            batch.skip('UNRESOLVED_DUPLICATE')
            continue
          }
          thread.detailed.push({ ...meta, event: null, tokens: usage(p.usage ?? p.token_usage) })
          continue
        }
        batch.sources.add('codex_token_count')
        if (!info?.total_token_usage) {
          if (!inWindow) continue
          if (response && info?.last_token_usage) {
            thread.legacy.push({ ...meta, event: response, tokens: usage(info.last_token_usage) })
          }
          else if (info?.last_token_usage) batch.skip('UNVERIFIED_USAGE')
          continue
        }
        const cumulative = usage(info.total_token_usage)
        const before = previous
        previous = cumulative
        // Keep a pre-year baseline, without counting out-of-window calls or
        // attributing their gaps to the requested year.
        if (!inWindow) {
          if (before && cumulative.totalTokens! < before.totalTokens!) resetAt = ownTurn
          continue
        }
        if (before && cumulative.totalTokens === before.totalTokens && consistent(before, cumulative)) {
          batch.duplicates++
          continue
        }
        const delta = before ? difference(cumulative, before) : cumulative
        if (!delta) {
          resetAt = ownTurn
          batch.skip('INCOMPLETE_SESSION')
          continue
        }
        // Snapshot-only history needs a previous baseline and a real turn
        // boundary. A last snapshot alone cannot establish a new call.
        if (!info.last_token_usage && (!before || !ownTurn || !delta.outputTokens)) {
          batch.skip('INCOMPLETE_SESSION')
          continue
        }
        if (info.last_token_usage && !consistent(delta, usage(info.last_token_usage))) {
          if (!thread.detailed.length) batch.skip('UNVERIFIED_USAGE')
          continue
        }
        if (resetAt && ownTurn && resetAt !== ownTurn) resetAt = undefined
        if ((inherited || resetAt !== undefined || !ownTurn) && !response && !id(p.event_id)) {
          if (!thread.detailed.length) batch.skip('UNRESOLVED_DUPLICATE')
          continue
        }
        const event = id(p.event_id) ?? JSON.stringify([key, ownTurn, cumulative.totalTokens])
        thread.legacy.push({ ...meta, event, tokens: delta, cumulativeOnly: !info.last_token_usage && !response })
      }
      catch {
        if (inWindow) batch.skip('UNVERIFIED_USAGE')
      }
    }
  }

  emit() {
    const batch = this.batch
    const responses = new Map<string, Observation>()
    const events = new Map<string, Observation>()
    const rejected = new Set<string>()
    const put = (target: Map<string, Observation>, key: string, row: Observation) => {
      const previous = target.get(key)
      if (!previous) return void target.set(key, row)
      if (!consistent(previous.tokens, row.tokens)) {
        rejected.add(key)
        batch.skip('UNVERIFIED_USAGE')
        return
      }
      batch.duplicates++
      if (!previous.at && row.at) target.set(key, row)
    }
    const turns = new Set<string>()
    for (const thread of this.threads.values()) {
      for (const row of thread.detailed) {
        put(responses, row.response!, row)
        if (row.turn) turns.add(row.turn)
      }
    }
    for (const thread of this.threads.values()) {
      const ambiguous = thread.detailed.some(row => !row.turn)
      const responseTimes = new Set(thread.detailed.map(row => row.at))
      for (const row of thread.legacy) {
        if (row.response && responses.has(row.response)) {
          batch.duplicates++
          continue
        }
        if (!row.response && thread.detailed.length && (!row.turn || ambiguous || turns.has(row.turn))) {
          // A response-level row takes precedence over the snapshot emitted
          // for that turn. Do not infer extra calls from a residual amount.
          if (row.turn && turns.has(row.turn) && thread.detailed.some(item =>
            item.turn === row.turn && consistent(item.tokens, row.tokens))) batch.duplicates++
          else batch.skip('UNRESOLVED_DUPLICATE')
          continue
        }
        if (!row.response && row.turn && turns.has(row.turn)) {
          batch.skip('UNRESOLVED_DUPLICATE')
          continue
        }
        // A context change can precede the previous response's snapshot.
        // Coincident events in the same thread are not proof of a separate
        // call, even when the inferred turn differs. Keep the actual response.
        if (!row.response && responseTimes.has(row.at)) {
          batch.skip('UNRESOLVED_DUPLICATE')
          continue
        }
        put(events, row.response ?? row.event!, row)
      }
    }
    for (const [source, rows] of [['codex_usage_record', responses], ['codex_token_count', events]] as const) {
      for (const [key, row] of rows) {
        if (rejected.has(key)) continue
        if (row.response && this.outside.has(row.response)) {
          batch.skip('UNRESOLVED_DUPLICATE')
          continue
        }
        const local = identity('codex', row.session, { responseId: row.response, eventId: row.response ? null : row.event })
        const model = publicModelId(row.model?.split('/').at(-1))
        if (row.cumulativeOnly && row.at) {
          batch.add({
            agentId: 'codex', adapterVersion: batch.version, source, identity: local, modelId: model,
            time: { precision: 'event', at: row.at }, kind: 'turn', modelRequests: null, tokens: row.tokens,
          })
        }
        else batch.response(source, local, row.at, model, row.tokens)
      }
    }
  }
}

// Only inspect the top-level sqlite_home key. Never expose other configuration.
async function configuredHome(root: string) {
  const config = await textFile(join(root, 'config.toml'), 1024 * 1024)
  for (const line of config?.split(/\r?\n/) ?? []) {
    if (/^\s*\[/.test(line)) break
    if (!/^\s*sqlite_home\s*=/.test(line)) continue
    const raw = line.match(/^\s*sqlite_home\s*=\s*("(?:[^"\\]|\\.)*"|'[^']*')\s*(?:#.*)?$/)?.[1]
    if (!raw) throw new Error('INVALID_CONFIG')
    const value = raw[0] === '"' ? JSON.parse(raw) : raw.slice(1, -1)
    return localPath(isAbsolute(value) ? value : resolve(root, value))
  }
}

async function supplement(root: string, data: Rollouts) {
  const { batch } = data
  const files = (await entries(root, batch)).filter(e => e.isFile() && /^state_\d+\.sqlite$/.test(e.name))
  const version = (name: string) => Number(name.slice(6, -7))
  const current = files.sort((a, b) => version(b.name) - version(a.name))[0]
  if (!current) return
  batch.sources.add('codex_threads')
  await readonlyDatabase(join(root, current.name), (db) => {
    const fields = columns(db, 'threads')
    const required = ['id', 'tokens_used']
    if (!required.every(key => fields.has(key)) || !['created_at', 'updated_at'].every(k => fields.has(k) || fields.has(k + '_ms'))) {
      batch.skip('UNSUPPORTED_LOG_FORMAT', true)
      return
    }
    const cols = [...required, ...['created_at', 'updated_at', 'created_at_ms', 'updated_at_ms', 'rollout_path', 'forked_from_id', 'parent_thread_id'].filter(k => fields.has(k))]
    if (fields.has('source')) cols.push("CASE WHEN source LIKE '%subagent%' THEN 1 ELSE 0 END AS is_child")
    const rows = db.prepare('SELECT ' + cols.join(',') + ' FROM threads ORDER BY id')
    for (const row of rows.iterate()) {
      const session = id(row.id)
      if (!session) {
        batch.skip('PARSE_ERROR')
        continue
      }
      batch.sessions.add(session)
      if (data.threads.has(session)) continue
      const linked = typeof row.rollout_path === 'string' && isAbsolute(row.rollout_path)
        && data.linked.has(resolve(row.rollout_path).replace(/\.zst$/, ''))
      const startedAt = epoch(row.created_at_ms, true) ?? epoch(row.created_at)
      const endedAt = epoch(row.updated_at_ms, true) ?? epoch(row.updated_at)
      if (!startedAt || !endedAt || startedAt > endedAt) {
        batch.skip('INCOMPLETE_SESSION')
        continue
      }
      if (endedAt < batch.window.startAt || startedAt >= batch.window.endAt) continue
      if (linked || data.excluded.has(session) || row.is_child || row.forked_from_id || row.parent_thread_id) {
        batch.skip('UNRESOLVED_DUPLICATE')
        continue
      }
      const amount = row.tokens_used
      if (amount !== null && (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0)) {
        batch.skip('UNVERIFIED_USAGE')
        continue
      }
      batch.add({
        agentId: 'codex', adapterVersion: batch.version, source: 'codex_threads',
        identity: identity('codex', session), modelId: 'unknown', kind: amount === null ? 'session_only' : 'session_total',
        tokens: { ...aggregateTokens([]), totalTokens: amount }, modelRequests: null,
        time: { precision: 'session', startedAt, endedAt },
      })
    }
  })
}

export class CodexAdapter extends LocalAdapter {
  readonly agentId = 'codex'
  get root() { return rootFor(this.options, 'CODEX_HOME', '.codex') }

  async sqliteRoot() {
    const env = this.options.env ?? (this.options.home ? {} : process.env)
    const override = env.CODEX_SQLITE_HOME
    const target = await configuredHome(this.root) ?? (override ? localPath(resolve(override)) : this.root)
    if (this.options.home) {
      const path = relative(this.options.home, target)
      if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path)) throw new Error('INVALID_TEST_ROOT')
    }
    return target
  }

  async detect() {
    if ((await stat(this.root))?.isDirectory()) return true
    return !!(await stat(await this.sqliteRoot()))?.isDirectory()
  }

  protected async scan(batch: Collection) {
    const data = new Rollouts(batch)
    for (const folder of ['sessions', 'archived_sessions']) {
      for await (const file of datedRollouts(join(this.root, folder), batch)) await data.read(file)
    }
    data.emit()
    try {
      await supplement(await this.sqliteRoot(), data)
    }
    catch {
      batch.skip('PARSE_ERROR', true)
    }
  }
}
