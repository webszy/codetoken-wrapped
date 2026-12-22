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
type Implemented = keyof typeof adapters
export type Choice = Implemented | 'all' | 'antigravity'
export const choices: Choice[] = [...Object.keys(adapters) as Implemented[], 'all', 'antigravity']

export async function dispatch(choice: Choice, options: Options = {}) {
  if (!choices.includes(choice)) throw new Error('INVALID_AGENT')
  const selected: Implemented[] = choice === 'all' ? Object.keys(adapters) as Implemented[]
    : choice === 'antigravity' ? ['antigravity-cli', 'antigravity-ide'] : [choice]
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
  return { window, collectedAt, batches, selectedAgentIds: choice === 'all' ? [] : selected }
}

export type Run = Awaited<ReturnType<typeof dispatch>>
