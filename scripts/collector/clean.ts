import { assertUniqueLocalUsage } from '../../shared/wrapped/local.ts'
import { sumCounts, validTokenMetrics } from '../../shared/wrapped/accounting.ts'
import { instant, metricKeys, publicModelId, sourceAgents } from '../../shared/wrapped/schema.ts'
import { attributeTime } from '../../shared/wrapped/time.ts'
import { antigravityEvidence } from './antigravity.ts'
import type { Collection, Row } from './local.ts'
import type { Run } from './dispatch.ts'

function valid(row: Row, batch: Collection) {
  if (batch.agentId !== row.agentId || sourceAgents[row.source] !== row.agentId
    || row.adapterVersion !== batch.version || !row.identity.sessionId || !validTokenMetrics(row.tokens)) return false
  if (row.modelRequests !== null && (!Number.isSafeInteger(row.modelRequests) || row.modelRequests < 0)) return false
  const time = row.time
  if (time.precision === 'event') {
    return instant.safeParse(time.at).success && time.at >= batch.window.startAt && time.at < batch.window.endAt
  }
  return attributeTime(time, batch.window).included
}

type Copy = { batch: Collection, row: Row }

function resolveImport(key: string, a: Copy, b: Copy) {
  const cli = a.row.agentId === 'antigravity-cli' ? a : b
  const ide = cli === a ? b : a
  if (cli.row.agentId === ide.row.agentId || cli.row.identity.sessionId !== ide.row.identity.sessionId
    || cli.row.time.precision !== 'event' || ide.row.time.precision !== 'event'
    || metricKeys.some(k => cli.row.tokens[k] !== ide.row.tokens[k])) return

  // Preserve the original IDE attribution for matching copies. A disputed
  // instant needs exactly one independent generation + response-step match.
  let keep = ide
  if (cli.row.time.at !== ide.row.time.at) {
    const confirmed = [cli, ide].filter(copy => antigravityEvidence.get(copy.batch)?.corroborated.has(key))
    if (confirmed.length !== 1) return
    keep = confirmed[0]!
  }
  if (cli.row.modelId !== ide.row.modelId) keep.row.modelId = 'unknown'
  const clone = keep === ide ? cli : ide
  // The copy's timestamp is disputed, but the usage itself was not omitted.
  if (cli.row.time.at !== ide.row.time.at) clone.batch.warn('UNRESOLVED_DUPLICATE')
  return clone
}

export function clean(run: Run) {
  // Resolve only verified Antigravity imports across different agents. The
  // same model or even the same provider ID in unrelated tools proves nothing.
  const imported = new Map<string, Copy>()
  const exclusions = run.batches.map(batch => antigravityEvidence.get(batch)?.excluded)
  const remove = new Set<Row>()
  for (const batch of run.batches) {
    for (const row of batch.records) {
      if (!valid(row, batch)) {
        remove.add(row)
        batch.skip('UNVERIFIED_USAGE')
        continue
      }
      row.modelId = publicModelId(row.modelId)
      if (row.agentId !== 'antigravity-cli' && row.agentId !== 'antigravity-ide') continue
      const key = row.identity.responseId
      if (!key || exclusions.some(ids => ids?.has(key))) {
        remove.add(row)
        batch.skip('UNRESOLVED_DUPLICATE')
        continue
      }
      const previous = imported.get(key)
      if (!previous) {
        imported.set(key, { row, batch })
        continue
      }
      const clone = resolveImport(key, previous, { row, batch })
      if (clone) {
        remove.add(clone.row)
        clone.batch.duplicates++
      }
      else {
        remove.add(previous.row)
        remove.add(row)
        previous.batch.skip('UNRESOLVED_DUPLICATE')
        batch.skip('UNRESOLVED_DUPLICATE')
      }
    }
  }
  for (const batch of run.batches) {
    let position = 0
    for (const row of batch.records) {
      if (!remove.has(row)) batch.records[position++] = row
    }
    batch.records.length = position
    try { assertUniqueLocalUsage(batch.records) }
    catch {
      // A violated identity contract must not compromise another adapter.
      batch.records.length = 0
      batch.skip('UNRESOLVED_DUPLICATE', true)
    }
    try {
      // Check safe integer bounds before combining independent agents.
      batch.coverage()
      sumCounts(batch.records.map(row => row.modelRequests))
    }
    catch {
      batch.records.length = 0
      batch.skip('UNVERIFIED_USAGE', true)
    }
  }
  return run
}
