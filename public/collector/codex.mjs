// CodeToken Wrapped v0.1 • Node.js 24.11+. Standalone, read-only, no third-party imports.
import { constants } from 'node:fs'
import { lstat, open, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, isAbsolute, join } from 'node:path'
import { createInterface } from 'node:readline'
import { createZstdDecompress } from 'node:zlib'

const YEAR = 2026
const rollout = /^rollout-[\w.-]+\.jsonl(?:\.zst)?$/
const dateParts = [/^\d{4}$/, /^(0[1-9]|1[0-2])$/, /^(0[1-9]|[12]\d|3[01])$/]
const models = new Set([
  'gpt-5', 'gpt-5-mini', 'gpt-5-codex', 'gpt-5.1', 'gpt-5.1-codex', 'gpt-5.1-codex-max',
  'gpt-5.1-codex-mini', 'gpt-5.2', 'gpt-5.2-codex', 'gpt-5.3-codex', 'gpt-5.3-codex-spark',
  'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.5', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-6-astra',
  'gpt-6-sol', 'gpt-6-luna', 'gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6.2-sol',
  'gpt-6.2-astra', 'gpt-6.3-astra', 'codex-auto-review', 'o3', 'o4-mini',
])

// Never serialize provider names, arbitrary model aliases or other log strings.
function modelName(value) {
  const name = typeof value === 'string' ? value.split('/').at(-1) : null
  return models.has(name) ? name : 'unknown'
}

const count = n => Number.isSafeInteger(n) && n >= 0

function usage(raw) {
  if (!raw) return null
  const input = raw.input_tokens
  const output = raw.output_tokens
  const cached = raw.cached_input_tokens ?? raw.cached_tokens ?? null
  if (!count(input) || !count(output)) return null
  const total = input + output
  if (!count(total)) return null
  if (raw.total_tokens != null && raw.total_tokens !== total) return null
  if (cached !== null && (!count(cached) || cached > input)) return null
  return { input, output, cached, total }
}

function difference(now, before) {
  return usage({
    input_tokens: now.input - before.input,
    output_tokens: now.output - before.output,
    cached_input_tokens: now.cached === null || before.cached === null ? null : now.cached - before.cached,
  })
}

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return null
  const day = value.slice(0, 10)
  const midnight = Date.parse(day)
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== day) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

async function* discover(directory, issues, depth = 0) {
  let entries
  try {
    const stat = await lstat(directory)
    if (!stat.isDirectory()) {
      issues.readErrors++
      return
    }
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if (error.code !== 'ENOENT') issues.readErrors++
    return
  }
  for (const entry of entries) {
    if (entry.isFile() && rollout.test(entry.name)) yield join(directory, entry.name)
    if (entry.isDirectory() && dateParts[depth]?.test(entry.name)) {
      yield* discover(join(directory, entry.name), issues, depth + 1)
    }
  }
}

// Only buffer one line and the normalized usage samples. No conversation history
// is retained. Closing the source on stream failure also handles corrupt archives.
async function readRollout(file, issues) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const source = handle.createReadStream({ autoClose: false })
    const stream = file.endsWith('.zst') ? source.pipe(createZstdDecompress()) : source
    if (stream !== source) source.on('error', error => stream.destroy(error))
    const lines = createInterface({ input: stream, crlfDelay: Infinity })
    const samples = []
    let session = basename(file).replace(/\.zst$/, '')
    let hasMeta = false
    let started = null
    let model = 'unknown'
    let previous = null
    let hasUsage = false
    for await (const line of lines) {
      // Normal rollouts place type before payload. Skip response items, user
      // messages and tool results without decoding their bodies as JSON.
      const header = line.slice(0, 512)
      if (!/"type"\s*:\s*"(session_meta|turn_context|token_count)"/.test(header)) continue
      let row
      try { row = JSON.parse(line) } catch { issues.skippedRecords++; continue }
      const p = row?.payload
      if (!p || typeof p !== 'object') continue
      if (row.type === 'session_meta' && !hasMeta) {
        const id = p.session_id || p.id
        if (typeof id === 'string' && id.length <= 128) session = id
        started = timestamp(p.timestamp)
        hasMeta = true
        continue
      }
      if (row.type === 'turn_context') {
        model = modelName(p.model)
        continue
      }
      if (row.type !== 'event_msg' || p.type !== 'token_count' || !p.info) continue

      const time = timestamp(row.timestamp)
      const cumulative = usage(p.info.total_token_usage)
      const last = usage(p.info.last_token_usage)
      const before = previous
      previous = cumulative
      // A resumed rollout can start with a large inherited total. Prefer its
      // last call. For cumulative-only records subtract the preceding snapshot,
      // including one from before the reporting year.
      let amount = last
      if (cumulative && before && cumulative.total === before.total) {
        issues.duplicates++
        continue
      }
      if (!last && cumulative) {
        if (before) amount = difference(cumulative, before)
        else if (!hasUsage && (!started || started.slice(0, 4) === time?.slice(0, 4))) amount = cumulative
      }
      hasUsage = true
      if (!time || !amount) { issues.skippedRecords++; continue }
      if (amount.total === 0) continue
      samples.push({ time, session, model, amount, cumulative })
    }
    return samples
  } finally {
    await handle.close()
  }
}

function increment(map, key, amount) {
  map.set(key, (map.get(key) ?? 0) + amount)
}

function sorted(map) {
  return Object.fromEntries([...map].sort(([a], [b]) => a.localeCompare(b, 'en')))
}

function longestStreak(days) {
  let previous, streak = 0, longest = 0
  for (const date of [...days.keys()].sort()) {
    const day = Date.parse(date) / 86400000
    streak = day === previous + 1 ? streak + 1 : 1
    longest = Math.max(longest, streak)
    previous = day
  }
  return longest
}

function aggregate(samples, issues) {
  const days = new Map(), hours = new Map(), byModel = new Map()
  const seen = new Set(), sessions = new Set()
  let input = 0, output = 0, cached = 0, from = null, to = null
  // Deduplicate before year filtering so a replay in January cannot re-count December.
  samples.sort((a, b) => a.time.localeCompare(b.time))
  for (const { time, session, model, amount, cumulative } of samples) {
    const key = JSON.stringify([session, cumulative
      ? [cumulative.input, cumulative.output]
      : [time, amount.input, amount.output, amount.cached]])
    if (seen.has(key)) { issues.duplicates++; continue }
    seen.add(key)
    if (!time.startsWith(YEAR + '-')) continue
    from ??= time
    to = time
    sessions.add(session)
    input += amount.input
    output += amount.output
    if (!count(input + output)) throw new RangeError()
    cached = cached === null || amount.cached === null ? null : cached + amount.cached
    increment(days, time.slice(0, 10), amount.total)
    increment(hours, time.slice(11, 13), 1)
    increment(byModel, model, amount.total)
  }

  const incomplete = issues.readErrors || issues.skippedRecords || cached === null
  const status = from ? (incomplete ? 'partial' : 'ok') : (incomplete ? 'error' : 'no_data')
  // This is the complete export boundary. Do not spread source records here.
  return {
    version: '0.1', source: 'codex', year: YEAR, timezone: 'UTC', status,
    coverage: from ? { from, to } : null,
    tokens: { total: input + output, input, output, cachedInput: from ? cached : null },
    activeDays: days.size, longestStreak: longestStreak(days), sessions: sessions.size,
    dailyTokens: sorted(days), modelTokens: sorted(byModel), hourlyActivity: sorted(hours),
    diagnostics: { duplicates: issues.duplicates, skippedRecords: issues.skippedRecords, readErrors: issues.readErrors },
  }
}

export async function collect(home = process.env.CODEX_HOME || join(homedir(), '.codex')) {
  const issues = { duplicates: 0, skippedRecords: 0, readErrors: 0 }
  const samples = []
  if (!isAbsolute(home)) throw new Error()
  for (const root of ['sessions', 'archived_sessions']) {
    for await (const file of discover(join(home, root), issues)) {
      try {
        for (const sample of await readRollout(file, issues)) samples.push(sample)
      } catch {
        issues.readErrors++
      }
    }
  }
  return aggregate(samples, issues)
}

if (import.meta.main) {
  let report
  try {
    report = await collect()
  } catch {
    report = aggregate([], { duplicates: 0, skippedRecords: 0, readErrors: 1 })
  }
  process.stdout.write(JSON.stringify(report) + '\n')
  if (report.status === 'error') process.exitCode = 1
}
