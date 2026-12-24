import { productSources } from '../../shared/wrapped/products.ts'
import { AntigravityAdapter } from './antigravity.ts'
import { ClaudeAdapter } from './claude.ts'
import { CodexAdapter } from './codex.ts'
import { GrokAdapter } from './grok.ts'
import { Collection, windowFor } from './local.ts'
import type { LocalAdapter, Options } from './local.ts'

const adapters = {
  'codex': (options: Options) => new CodexAdapter(options),
  'claude-code': (options: Options) => new ClaudeAdapter(options),
  'grok-cli': (options: Options) => new GrokAdapter(options),
  'antigravity-cli': (options: Options) => new AntigravityAdapter('antigravity-cli', options),
  'antigravity-ide': (options: Options) => new AntigravityAdapter('antigravity-ide', options),
}
export type Choice = 'codex' | 'claude-code' | 'grok-cli' | 'antigravity'
export const choices: Choice[] = ['codex', 'claude-code', 'grok-cli', 'antigravity']

export async function dispatch(choice: Choice, options: Options = {}) {
  if (!choices.includes(choice)) throw new Error('INVALID_AGENT')
  const selected = choice === 'antigravity' ? [...productSources.antigravity] : [choice]
  const collectedAt = options.collectedAt ?? new Date().toISOString()
  const window = windowFor({ ...options, collectedAt })
  const batches: Collection[] = []
  for (const name of selected) {
    const adapter: LocalAdapter = adapters[name](options)
    try {
      batches.push(await adapter.collect(window))
    }
    catch {
      const failed = new Collection(adapter, window)
      failed.detected = true
      failed.skip('PARSE_ERROR', true)
      batches.push(failed)
    }
  }
  return { window, collectedAt, batches, selectedAgentIds: selected }
}

export type Run = Awaited<ReturnType<typeof dispatch>>
