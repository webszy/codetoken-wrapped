import { join } from 'node:path'
import { aggregateTokens, normalizeTokenMetrics, sumCounts } from '../../shared/wrapped/accounting.ts'
import { metricKeys, publicModelId } from '../../shared/wrapped/schema.ts'
import type { TokenMetrics } from '../../shared/wrapped/schema.ts'
import { entries, jsonLines, object, stat, textFile } from './files.ts'
import type { Fields } from './files.ts'
import { epoch, id, identity, LocalAdapter, modelParts, rootFor, time } from './local.ts'
import type { Collection, ModelPart, Row } from './local.ts'

function metrics(u: Fields, headless: boolean) {
  const count = (key: string, alt: string) => (u[key] ?? u[alt] ?? null) as number | null
  const cache = headless ? 'separate' : 'included'
  const result = normalizeTokenMetrics({
    reportedInput: count('inputTokens', 'input_tokens'), reportedOutput: count('outputTokens', 'output_tokens'),
    reportedTotal: count('totalTokens', 'total_tokens'), reasoning: count('reasoningTokens', 'reasoning_tokens'),
    cachedRead: count(headless ? 'cacheReadInputTokens' : 'cachedReadTokens', 'cache_read_input_tokens'),
    cacheCreation: count(headless ? 'cacheCreationInputTokens' : 'cacheCreationTokens', 'cache_creation_input_tokens'),
  }, { cachedRead: cache, cacheCreation: cache, reasoning: 'included' })
  if (result.totalTokens === null) throw new Error('UNVERIFIED_USAGE')
  return result
}

function calls(usage: Fields) {
  const value = usage.modelCalls ?? usage.model_calls
  if (value == null) return null
  if (usage.model_calls != null && usage.model_calls !== value) throw new Error('INVALID_COUNT')
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('INVALID_COUNT')
  return value
}

function partitions(models: Fields, total: TokenMetrics, requests: number | null, headless: boolean) {
  const rows: ModelPart[] = []
  for (const [name, value] of Object.entries(models)) {
    const part = object(value)
    if (!part) return
    rows.push({ modelId: publicModelId(name), tokens: metrics(part, headless), modelRequests: calls(part) })
  }
  const sums = aggregateTokens(rows.map(row => row.tokens))
  // A null sum can hide individual values that the parent cannot substantiate.
  for (const key of metricKeys) {
    if (total[key] !== sums[key] || (total[key] === null && rows.some(row => row.tokens[key] !== null))) return
  }
  const counts = rows.map(row => row.modelRequests)
  const exact = sumCounts(counts)
  const known = sumCounts(counts, true)
  if (requests !== null && ((exact !== null && exact !== requests) || (known !== null && known > requests))) return
  return rows
}

// Null parent counts can hide an overflowing model subtotal across turns.
// Discard the disputed breakdowns together, never based on input order.
function checkPartialCalls(rows: Row[]) {
  const partial = rows.filter(row => row.modelRequests === null
    && modelParts.get(row)?.some(part => part.modelRequests !== null))
  if (!partial.length) return
  try {
    sumCounts(rows.flatMap(row => (modelParts.get(row) ?? [row]).map(part => part.modelRequests)), true)
  }
  catch (error) {
    if (!(error instanceof RangeError)) throw error
    for (const row of partial) {
      modelParts.delete(row)
      row.modelId = 'unknown'
    }
  }
}

async function sessionInfo(path: string) {
  const text = await textFile(join(path, 'summary.json'), 1024 * 1024)
  const summary = text ? object(JSON.parse(text)) : undefined
  return {
    child: !!summary?.parent_session_id && summary.session_kind !== 'fork' || summary?.session_kind === 'subagent',
    session: id(summary?.sessionId) ?? id(summary?.session_id),
  }
}

export class GrokAdapter extends LocalAdapter {
  readonly agentId = 'grok-cli'
  override readonly version = '1.0.1'
  get root() { return rootFor(this.options, 'GROK_HOME', '.grok') }
  async detect() {
    return !!(await stat(this.root))?.isDirectory()
  }

  protected async scan(batch: Collection) {
    const sessions = join(this.root, 'sessions')
    const events = new Map<string, Row>()
    const rejected = new Set<string>()
    const acpSessions = new Set<string>()
    const accept = (row: Fields, headless: boolean, fallback: string | null) => {
      const params = object(row.params)
      const update = headless ? row : object(params?.update)
      if (!update || (!headless && update.sessionUpdate !== 'turn_completed')) return
      if (headless && row.type && !['end', 'result', 'error'].includes(String(row.type))) return
      const session = id(params?.sessionId) ?? id(row.sessionId) ?? id(row.session_id) ?? fallback
      const event = id(update.prompt_id) ?? id(update.promptId) ?? id(row.eventId) ?? id(update.eventId)
        ?? id(row.requestId) ?? id(row.request_id)
      const rawTime = row.timestamp ?? update.timestamp
      const at = typeof rawTime === 'number' ? epoch(rawTime, rawTime >= 1e12) : time(rawTime)
      if (at && (at < batch.window.startAt || at >= batch.window.endAt)) return
      if (!session || !event) return batch.skip('UNRESOLVED_DUPLICATE')
      if (!at) return batch.skip('MISSING_TIMESTAMP')
      batch.sessions.add(session)
      const meta = object(update._meta)
      const u = object(update.usage) ?? (!headless ? object(meta?.usage) : undefined)
      if (!u) return batch.skip('INCOMPLETE_SESSION')
      const tokens = metrics(u, headless)
      if (update.usage_is_incomplete === true || update.usageIsIncomplete === true || u.usageIsIncomplete === true) {
        batch.skip('INCOMPLETE_SESSION', true)
      }
      if (!headless) acpSessions.add(session)
      // num_turns only counts main-agent rounds. It excludes subagent calls.
      const modelRequests = calls(u)
      const rawSplit = u.modelUsage ?? u.model_usage ?? row.modelUsage ?? row.model_usage
      const split = object(rawSplit)
      let parts: ModelPart[] | undefined
      if (split && Object.keys(split).length) {
        try {
          parts = partitions(split, tokens, modelRequests, headless)
        }
        catch { /* Keep the verified turn if the optional breakdown is malformed. */ }
      }
      const observation: Row = {
        agentId: this.agentId, adapterVersion: this.version, kind: 'turn',
        source: headless ? 'grok_headless' : 'grok_acp',
        identity: identity(this.agentId, session, { eventId: event }), time: { precision: 'event', at },
        tokens, modelRequests: modelRequests ?? sumCounts((parts ?? []).map(row => row.modelRequests)),
        // A turn label alone cannot establish which models handled multiple calls.
        modelId: parts?.length === 1 ? parts[0]!.modelId
          : rawSplit == null && modelRequests === 1 ? publicModelId(update.model) : 'unknown',
      }
      // Even a sole model may have no reported call count. Keep that null.
      if (parts) modelParts.set(observation, parts)
      const previous = events.get(event)
      if (!previous) events.set(event, observation)
      else if (metricKeys.some(k => previous.tokens[k] !== null && tokens[k] !== null && previous.tokens[k] !== tokens[k])) {
        rejected.add(event)
      }
      else {
        batch.duplicates++
        if (!headless && previous.source === 'grok_headless') events.set(event, observation)
      }
    }
    for (const group of await entries(sessions, batch)) {
      if (!group.isDirectory()) continue
      const directory = join(sessions, group.name)
      for (const entry of await entries(directory, batch)) {
        if (!entry.isDirectory()) continue
        const folder = join(directory, entry.name)
        try {
          const info = await sessionInfo(folder)
          if (info.child) {
            // Parent spend may already contain this entire child.
            batch.skip('UNRESOLVED_DUPLICATE', true)
            continue
          }
          const files = await entries(folder, batch)
          const active = files.filter(file => file.isFile() && ['updates.jsonl', 'headless.json', 'headless.jsonl'].includes(file.name))
          if (!active.length && files.some(f => f.name === 'summary.json')) batch.skip('INCOMPLETE_SESSION', true)
          for (const entry of active.sort((a, b) => Number(b.name === 'updates.jsonl') - Number(a.name === 'updates.jsonl'))) {
            const headless = entry.name !== 'updates.jsonl'
            batch.sources.add(headless ? 'grok_headless' : 'grok_acp')
            const path = join(folder, entry.name)
            if (entry.name === 'headless.json') {
              const row = object(JSON.parse(await textFile(path, 8 * 1024 * 1024) ?? 'null'))
              if (row) accept(row, true, info.session)
              continue
            }
            let completed = false
            for await (const row of jsonLines(path, batch)) {
              if (object(object(row.params)?.update)?.sessionUpdate === 'turn_completed') completed = true
              try { accept(row, headless, info.session) }
              catch { batch.skip('UNVERIFIED_USAGE') }
            }
            if (!headless && !completed) batch.skip('INCOMPLETE_SESSION')
          }
        }
        catch {
          batch.skip('PARSE_ERROR', true)
        }
      }
    }
    for (const [key, row] of events) {
      if (rejected.has(key) || (row.source === 'grok_headless' && acpSessions.has(row.identity.sessionId!))) {
        batch.skip('UNRESOLVED_DUPLICATE')
      }
      else batch.add(row)
    }
    checkPartialCalls(batch.records)
  }
}
