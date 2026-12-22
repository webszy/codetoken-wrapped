import { join } from 'node:path'
import { normalizeTokenMetrics } from '../../shared/wrapped/accounting.ts'
import type { TokenMetrics } from '../../shared/wrapped/schema.ts'
import { entries, jsonLines, object, stat } from './files.ts'
import type { Fields } from './files.ts'
import type { Collection } from './local.ts'
import { id, identity, LocalAdapter, rootFor, time } from './local.ts'

interface Snapshot {
  session: string
  request: string | null
  response: string | null
  model: string | null
  at: string | null
  tokens: TokenMetrics
  final: boolean
}

function claudeUsage(usage: Fields) {
  const count = (key: string) => (usage[key] ?? null) as number | null
  return normalizeTokenMetrics({
    reportedInput: count('input_tokens'), reportedOutput: count('output_tokens'), reportedTotal: count('total_tokens'),
    cachedRead: count('cache_read_input_tokens'), cacheCreation: count('cache_creation_input_tokens'), reasoning: null,
  }, { cachedRead: 'separate', cacheCreation: 'separate', reasoning: 'included' })
}

async function* files(root: string, batch: Collection) {
  for (const project of await entries(root, batch)) {
    if (!project.isDirectory()) continue
    const directory = join(root, project.name)
    for (const entry of await entries(directory, batch)) {
      const path = join(directory, entry.name)
      if (entry.isFile() && entry.name.endsWith('.jsonl')) yield path
      if (!entry.isDirectory()) continue
      const subs = join(path, 'subagents')
      for (const sub of await entries(subs, batch)) {
        if (sub.isFile() && sub.name.endsWith('.jsonl')) yield join(subs, sub.name)
      }
    }
  }
}

export class ClaudeAdapter extends LocalAdapter {
  readonly agentId = 'claude-code'
  get root() { return rootFor(this.options, 'CLAUDE_CONFIG_DIR', '.claude') }

  async detect() {
    return !!(await stat(this.root))?.isDirectory()
  }

  protected async scan(batch: Collection) {
    const snapshots = new Map<string, Snapshot>()
    const aliases = new Map<string, string>()
    const conflicts = new Set<string>()
    for await (const path of files(join(this.root, 'projects'), batch)) {
      batch.sources.add('claude_messages')
      for await (const row of jsonLines(path, batch)) {
        if (row.type !== 'assistant') continue
        const message = object(row.message)
        const usage = object(message?.usage)
        if (!message || !usage || message.model === '<synthetic>') continue
        const session = id(row.sessionId)
        const request = id(row.requestId)
        const response = id(message.id)
        if (!session || (!request && !response)) {
          batch.skip('UNRESOLVED_DUPLICATE')
          continue
        }
        batch.sessions.add(session)
        const keys = [response && 'r:' + response, request && 'q:' + request].filter((v): v is string => !!v)
        const existing = keys.map(k => aliases.get(k)).filter((v): v is string => !!v)
        const key = existing[0] ?? keys[0]!
        keys.forEach(k => aliases.set(k, key))
        if (existing.some(k => k !== key)) existing.forEach(k => conflicts.add(k))
        let tokens
        try {
          tokens = claudeUsage(usage)
        }
        catch {
          conflicts.add(key)
          batch.skip('UNVERIFIED_USAGE')
          continue
        }
        const snapshot: Snapshot = {
          session, request, response, model: id(message.model), at: time(row.timestamp), tokens,
          final: !!id(message.stop_reason) || row.isFinal === true || message.type === 'message_stop',
        }
        const previous = snapshots.get(key)
        if (!previous) snapshots.set(key, snapshot)
        else {
          batch.duplicates++
          if ((previous.response && response && previous.response !== response)
            || (previous.final && snapshot.final && JSON.stringify(previous.tokens) !== JSON.stringify(tokens))) {
            conflicts.add(key)
          }
          if (!previous.final && snapshot.final) snapshots.set(key, snapshot)
        }
      }
    }
    for (const [key, row] of snapshots) {
      if (conflicts.has(key)) batch.skip('UNRESOLVED_DUPLICATE')
      else if (!row.final) batch.skip('INCOMPLETE_SESSION')
      else batch.response('claude_messages', identity(this.agentId, row.session, {
        responseId: row.response, requestId: row.request,
      }), row.at, row.model, row.tokens)
    }
  }
}
