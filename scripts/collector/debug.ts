import { parseArgs } from 'node:util'
import { aggregateTokens } from '../../shared/wrapped/accounting.ts'
import { assertUniqueLocalUsage } from '../../shared/wrapped/local.ts'
import { CodexAdapter } from './codex.ts'

try {
  const { values } = parseArgs({ options: {
    year: { type: 'string' }, timezone: { type: 'string' }, root: { type: 'string' },
    summary: { type: 'boolean', default: false },
  } })
  const batch = await new CodexAdapter({
    year: values.year ? Number(values.year) : undefined, timeZone: values.timezone,
    env: values.root ? { CODEX_HOME: values.root } : undefined,
  }).collect()
  assertUniqueLocalUsage(batch.records)
  const coverage = batch.coverage()
  const models = [...new Set(batch.records.map(row => row.modelId))]
  const details = {
    coverage, warnings: batch.warnings(), sessionsRead: batch.sessions.size, duplicates: batch.duplicates,
    records: batch.records.length, sqliteFallbacks: batch.records.filter(row => row.source === 'codex_threads').length,
    observedTokens: aggregateTokens(batch.records.map(row => row.tokens)),
    models: models.map(modelId => ({
      modelId, tokens: aggregateTokens(batch.records.filter(row => row.modelId === modelId).map(row => row.tokens)),
    })),
  }
  console.log(JSON.stringify({ detected: batch.detected, status: coverage.status, ...(values.summary ? details : {}) }))
}
catch {
  console.error('CODEX_VALIDATION_FAILED')
  process.exitCode = 1
}
