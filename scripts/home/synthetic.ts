import { readFileSync } from 'node:fs'
import { aggregate } from '../collector/aggregate.ts'
import { Collection, identity, windowFor } from '../collector/local.ts'
import { collectorVersion } from '../collector/report.ts'
import { validateReport } from '../../shared/wrapped/consistency.ts'
import { sourceAgents } from '../../shared/wrapped/schema.ts'
import type { SourceType } from '../../shared/wrapped/schema.ts'

const sources: SourceType[] = ['codex_token_count', 'claude_messages', 'grok_acp', 'antigravity_cli_sqlite',
  'antigravity_ide_local', 'cursor_local', 'gemini_cli_local', 'opencode_local']
const models = JSON.parse(readFileSync('shared/wrapped/report-v1.schema.json', 'utf8')).properties.models.items.properties.modelId.enum

export const syntheticSources = {
  codex: ['codex_token_count'], claude: ['claude_messages'], grok: ['grok_acp'],
  antigravity: ['antigravity_cli_sqlite', 'antigravity_ide_local'],
} as const

// Synthetic aggregate inputs only. No local history or account information.
export function synthetic(count: number | SourceType[] = 1, modelCount = 5, gaps = false, days = 365) {
  const collectedAt = '2027-01-01T00:00:00.000Z'
  const window = windowFor({ year: 2026, timeZone: 'UTC', collectedAt })
  const tokens = { totalTokens: 234567, inputTokens: 200000, outputTokens: 34567,
    cachedReadTokens: 100000, cacheCreationTokens: 23456, reasoningTokens: 12345 }
  const inputs = Array.isArray(count) ? count : sources.slice(0, count)
  const selectedAgentIds = Array.isArray(count) || count === 1 ? inputs.map(source => sourceAgents[source]) : []
  const batches = inputs.map((source) => {
    const agentId = sourceAgents[source]
    const batch: Collection = new Collection({ agentId, version: '1.0.0' }, window)
    batch.detected = true
    for (let i = 0; i < days; i++) {
      batch.response(source, identity(agentId, String(i)), new Date(Date.UTC(2026, 0, i + 1, i % 24)).toISOString(),
        models[i % modelCount], tokens)
    }
    if (gaps) {
      batch.add({ agentId, adapterVersion: batch.version, source, identity: identity(agentId, 'session'),
        kind: 'session_total', time: { precision: 'session', startedAt: '2026-01-01T00:00:00.000Z', endedAt: '2026-01-02T12:00:00.000Z' },
        modelId: 'unknown', modelRequests: null, tokens: { ...tokens, inputTokens: null } })
    }
    return batch
  })
  const checked = validateReport({
    schemaVersion: '1.0.0',
    metadata: { ...window, collectedAt, generatedAt: collectedAt, scope: 'current_device_available_history', collectorVersion },
    ...aggregate({ window, collectedAt, batches, selectedAgentIds }),
  })
  if (!checked.ok) throw new Error(JSON.stringify(checked.issues.slice(0, 3)))
  return checked.report
}
