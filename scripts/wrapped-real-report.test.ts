import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { drizzle } from 'drizzle-orm/d1'
import { effectScope, shallowRef } from 'vue'
import { reportProfile, usePersonalReport } from '../app/composables/usePersonalReport.ts'
import { resolveAnnualLevel } from '../app/utils/report/annual-level.ts'
import { part } from '../app/utils/report/habits-print.ts'
import { toPersonalLetterData } from '../app/utils/report/letter-data.ts'
import { createLetterFixture } from '../app/utils/report/letter-fixture.ts'
import { deriveActivity } from '../shared/wrapped/accounting.ts'
import type { WrappedReportV1 } from '../shared/wrapped/schema.ts'
import { getReportBody } from './home/server/services/report-body.ts'
import { taskEndpoint } from './home/server/services/endpoint.ts'
import { createTask, getTask } from './home/server/services/report-tasks.ts'
import { upload } from './home/upload.ts'
import { synthetic } from './home/synthetic.ts'
import { fixture } from './home/test-fixture.ts'

function sample(name: string): WrappedReportV1 {
  return JSON.parse(readFileSync(`scripts/fixtures/wrapped/synthetic-${name}.valid.json`, 'utf8'))
}

test('owner reads the exact published V1 from an unlocked task, with no writes or historical fallback', async (t) => {
  const f = await fixture(t)
  const db = f.env.WRAPPED_DB
  const report = synthetic(1, 1, false, 2)
  const read = () => getReportBody(db, 'owner', 'annual', 1, f.id)
  assert.equal(await read(), null)
  assert.equal((await f.post(JSON.stringify(report))).status, 202)
  assert.equal(await read(), null)
  await f.deliver([f.messages.pop()!])
  const changes = () => f.sql.prepare('SELECT total_changes() AS n').get()!.n
  const before = changes()
  assert.deepEqual(await read(), { reportId: 'annual', version: 1, taskId: f.id, report })
  assert.equal(await getReportBody(db, 'other', 'annual', 1, f.id), null)
  assert.equal(await getReportBody(db, 'owner', 'annual', 1, crypto.randomUUID()), null)
  assert.equal(await getReportBody(db, 'owner', 'other', 1, f.id), null)
  assert.equal(await getReportBody(db, 'owner', 'annual', 2, f.id), null)
  assert.equal(changes(), before)
  const next = await f.task('codex')
  const replacement = synthetic(1, 2, true, 4)
  assert.equal((await next.post(JSON.stringify(replacement))).status, 202)
  await f.deliver([f.messages.pop()!])
  assert.equal(await read(), null)
  assert.equal(await getReportBody(db, 'owner', 'annual', 2, f.id), null)
  const current = () => getReportBody(db, 'owner', 'annual', 2, next.id)
  assert.deepEqual((await current())?.report, replacement)
  f.sql.prepare('UPDATE report_submissions SET report_json=? WHERE version=2').run(JSON.stringify(report))
  await assert.rejects(current, /INVALID_STORED_REPORT/)
})

test('owner handler checks Clerk session, canonical version, task header and private cache policy', async (t) => {
  const f = await fixture(t)
  const db = drizzle(f.env.WRAPPED_DB)
  const task = await createTask(db, 'user-a', 'codex')
  const report = synthetic(1, 2, false, 4)
  const response = await upload(new Request('https://example.org/api/report-tasks/' + task.taskId + '/submit', {
    method: 'POST', headers: { Authorization: 'Bearer ' + task.submissionToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
  }), f.env, task.taskId)
  assert.equal(response.status, 202)
  await f.deliver()
  const status = await getTask(db, 'user-a', task.taskId)
  assert.ok(status?.isCurrent)

  // Supply only the Nitro auto-imports used by a GET, in this isolated Node test process.
  const headers = new Headers()
  let code = 200
  let version = String(status.version)
  let taskHeader = task.taskId
  const helpers = {
    defineEventHandler: (handler: unknown) => handler,
    getRouterParam: (_: unknown, name: string) => name === 'id' ? task.reportId : version,
    getRequestHeader: (_: unknown, name: string) => name === 'x-report-task' ? taskHeader : undefined,
    setResponseHeader: (_: unknown, name: string, value: string) => headers.set(name, value),
    setResponseStatus: (_: unknown, value: number) => { code = value },
  }
  Object.assign(globalThis, helpers)
  t.after(() => {
    for (const name of Object.keys(helpers)) Reflect.deleteProperty(globalThis, name)
  })
  const handler = taskEndpoint('report')
  async function request(owner: string, expected: number) {
    code = 200
    headers.delete('cache-control')
    const result = await handler({
      path: '/api/reports/' + task.reportId + '/versions/' + version,
      context: {
        auth: ({ acceptsToken }: { acceptsToken: string }) => ({
          isAuthenticated: !!owner && acceptsToken === 'session_token', userId: owner,
        }),
        cloudflare: { env: { ...f.env, TASK_READ: f.limiter } },
      },
    } as Parameters<typeof handler>[0])
    assert.equal(headers.get('cache-control'), 'private, no-store')
    assert.equal(code, expected)
    if (expected !== 200) assert.equal(result.data, null)
    return result.data
  }
  await request('', 401)
  await request('user-b', 404)
  assert.deepEqual(await request('user-a', 200), {
    taskId: task.taskId, reportId: task.reportId, version: status.version, report,
  })
  taskHeader = ''
  await request('user-a', 404)
  taskHeader = task.taskId
  for (version of ['0', '01', '1e0', '9007199254740992']) await request('user-a', 404)
})

test('personal levels use the observed total without combining overlapping dimensions', () => {
  const report = createLetterFixture()
  const data = toPersonalLetterData(report)
  assert.equal(data.personal, true)
  assert.deepEqual(data.identity, resolveAnnualLevel(100_000_000))
  assert.equal(data.agentCount, 5)
  assert.equal(data.agents.points.length, 4)
  assert.equal(data.agents.points.find(p => p.label === 'Antigravity')?.value, 31_684_721)
  assert.equal(data.modelCount, report.summary.modelCount)
  assert.equal(data.modelRequests, report.summary.modelRequests)
  assert.equal(data.totalTokens, data.tokens.inputTokens! + data.tokens.outputTokens!)
  assert.equal(data.totalTokens, data.agents.total)
  assert.equal(data.totalTokens, data.models.total)
  assert.deepEqual(data.tokens, report.summary.tokens)
  const partial = toPersonalLetterData(sample('multi-agent'))
  assert.equal(partial.models.points[0]!.share, 170 / 290)
  assert.equal(partial.totalTokens, 370)
  assert.deepEqual(partial.identity, resolveAnnualLevel(0))
  assert.deepEqual(partial.unattributed, { model: 80, date: 80, hour: 130 })
  assert.deepEqual(partial.hours.peaks.map(p => p.label), ['01', '13'])
  assert.equal(partial.hours.total, 240)
  assert.equal(partial.months.total, 290)
  assert.equal(partial.weekdays.peaks.length, 0)
  const missing = toPersonalLetterData(createLetterFixture(2026, 'missing'))
  assert.equal(missing.tokens.inputTokens, null)
  assert.equal(missing.hours.points[4]!.value, null)
  assert.equal(missing.hours.points[5]!.value, 0)
  assert.throws(() => toPersonalLetterData(sample('empty')))
  assert.throws(() => toPersonalLetterData({ ...report, activity: { ...report.activity, longestStreak: 365 } }))
})

test('weekday means use ended local dates and include observed zeros, independent of cumulative totals', () => {
  const report = synthetic(1, 1, false, 15)
  const [a, b] = [report.daily[0]!, report.daily[7]!]
  // Move one Thursday's tokens to Friday, preserving the measured zero.
  const friday = report.daily[1]!
  for (const key of Object.keys(b.tokens) as (keyof typeof b.tokens)[]) {
    friday.tokens[key]! += b.tokens[key]!
    b.tokens[key] = 0
  }
  report.activity = deriveActivity(report.daily, report.hourly)
  report.metadata.endAt = report.metadata.collectedAt = '2026-01-15T15:00:00.000Z'
  const data = toPersonalLetterData(report)
  const thu = data.weekdays.points[3]!
  assert.equal(thu.sampleDays, 2)
  assert.equal(thu.subtotal, a.tokens.totalTokens)
  assert.equal(thu.value, a.tokens.totalTokens! / 2)
  assert.equal(thu.share, null)
  assert.equal(data.weekdays.peaks[0]?.label, 'Fri')
  assert.equal(data.months.points[0]!.monthState, 'ongoing')
  assert.equal(data.months.points[0]!.sampleDays, 15)
  assert.equal(data.months.points[1]!.monthState, 'future')
  assert.equal(data.hours.points[0]!.activityEvents, report.hourly[0]!.activityEvents)
  assert.equal(data.longestStreak, 15)
})

test('Shanghai midnight, ongoing months, missing days and real zero use the collection window', () => {
  const report = sample('zero')
  report.metadata.endAt = report.metadata.collectedAt = '2026-02-28T16:00:00.000Z'
  const data = toPersonalLetterData(report)
  assert.equal(data.activeDays, 1)
  assert.equal(data.weekdays.points[3]!.value, 0)
  assert.equal(data.weekdays.points[3]!.sampleDays, 1)
  assert.equal(data.weekdays.points[4]!.value, null)
  assert.deepEqual(data.months.points.slice(0, 3).map(p => [p.monthState, p.value]),
    [['partial', 0], ['missing', null], ['future', null]])
  for (const s of [data.models, data.agents, data.hours, data.months, data.weekdays]) {
    assert.equal(s.peaks.length, 0)
    assert.ok(s.points.every(p => p.share === null))
  }
  report.metadata.endAt = report.metadata.collectedAt = '2025-12-31T18:00:00.000Z'
  const first = toPersonalLetterData(report)
  assert.equal(first.weekdays.total, null)
  assert.equal(first.months.total, 0)
})

test('large totals and skewed shares preserve precision and avoid fabricated percentages', () => {
  for (const total of [1e6, 1e8, 1e9, Number.MAX_SAFE_INTEGER]) {
    const report = sample('zero')
    for (const row of [report.summary, ...report.daily, ...report.hourly, ...report.models, ...report.agents]) {
      row.tokens.totalTokens = row.tokens.inputTokens = total
    }
    report.activity = deriveActivity(report.daily, report.hourly)
    const data = toPersonalLetterData(report)
    assert.equal(data.totalTokens, total)
    assert.equal(data.months.peaks[0]?.value, total)
    assert.equal(data.models.points[0]!.share, 1)
  }
  assert.equal(part({ label: 'large', value: 999999, share: .999999 }), '>99.9%')
  assert.equal(part({ label: 'small', value: 1, share: .000001 }), '<0.1%')
})

test('extreme model skew is measured separately from a tie in hourly activity', () => {
  const report = synthetic(1, 2, false, 2)
  const set = (row: Pick<WrappedReportV1['summary'], 'tokens'>, total: number) => {
    row.tokens = { totalTokens: total, inputTokens: total, outputTokens: 0, cachedReadTokens: 0, cacheCreationTokens: 0, reasoningTokens: 0 }
  }
  set(report.summary, 1e9)
  set(report.agents[0]!, 1e9)
  for (const rows of [report.models, report.daily, report.hourly]) {
    set(rows[0]!, 1)
    set(rows[1]!, 1e9 - 1)
  }
  report.activity = deriveActivity(report.daily, report.hourly)
  const result = toPersonalLetterData(report)
  assert.equal(report.activity.mostActiveHour, 0)
  assert.equal(result.hours.peaks[0]?.label, '01')
  assert.deepEqual(result.models.points.map(part), ['>99.9%', '<0.1%'])
})

test('partial month and weekday subtotals never count unknown daily totals as zero samples', () => {
  const report = createLetterFixture(2026, 'missing')
  const day = report.daily[0]!
  const before = toPersonalLetterData(report)
  const month = before.months.points[0]!
  const thu = before.weekdays.points[3]!
  const amount = day.tokens.totalTokens!
  report.daily[1]!.tokens.totalTokens! += amount
  day.tokens.totalTokens = null
  report.activity = deriveActivity(report.daily, report.hourly)
  const after = toPersonalLetterData(report)
  assert.equal(after.months.points[0]!.value, month.value)
  assert.equal(after.months.points[0]!.sampleDays, month.sampleDays! - 1)
  assert.equal(after.weekdays.points[3]!.value, (thu.subtotal! - amount) / (thu.sampleDays! - 1))
  assert.equal(after.activeDays, before.activeDays)
  assert.equal(after.longestStreak, before.longestStreak)
  assert.equal(after.months.points[5]!.monthState, 'missing')
})

test('identity comes only from the account profile, without email or synthetic fallback', () => {
  const user = { fullName: '   ', firstName: 'Alice', username: 'alice01', imageUrl: 'https://example.org/a' }
  assert.deepEqual(reportProfile(user), { nickname: 'alice01', avatarUrl: user.imageUrl })
  assert.deepEqual(reportProfile(null), { nickname: '—', avatarUrl: '' })
  assert.equal(reportProfile({ ...user, imageUrl: 'data:image/png,' }).avatarUrl, '')
})

test('switching from the latest report to a saved version derives the level from that version alone', async (t) => {
  const reportId = crypto.randomUUID()
  const current = { reportId, taskId: crypto.randomUUID(), version: 2, saved: false }
  const saved = { reportId, taskId: crypto.randomUUID(), version: 1, saved: true }
  const key = shallowRef(current)
  const scope = effectScope()
  t.after(() => scope.stop())
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const version = url.endsWith('/versions/1') ? saved : current
    assert.equal(new Headers(init.headers).get('X-Report-View'), version.saved ? 'saved' : null)
    const report = createLetterFixture(2026, version.saved ? 'single' : 'all')
    return Response.json({ success: true, data: { ...version, report } })
  })
  const loader = scope.run(() => usePersonalReport(key, () => assert.fail()))!
  await flush()
  assert.deepEqual(loader.report.value?.identity, resolveAnnualLevel(100_000_000))
  key.value = saved
  await flush()
  // Adding the single report's cache reads to its total would wrongly promote it to Lv.2.
  assert.equal(loader.report.value?.totalTokens, 69_582_026)
  assert.deepEqual(loader.report.value?.identity, resolveAnnualLevel(0))
})

test('owner requests are scoped, cancellable, retriable and deduplicated even when an old fetch resolves late', async (t) => {
  const first = { reportId: crypto.randomUUID(), taskId: crypto.randomUUID(), version: 1 }
  const next = { ...first, taskId: crypto.randomUUID(), version: 2 }
  const key = shallowRef<typeof first>()
  const replies: ((r: Response) => void)[] = []
  const calls: { url: string, init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Promise<Response>(resolve => replies.push(resolve))
  })
  const scope = effectScope()
  t.after(() => scope.stop())
  let checks = 0
  const loader = scope.run(() => usePersonalReport(key, () => { checks++ }))!
  assert.equal(calls.length, 0)
  key.value = first
  await loader.load()
  assert.equal(calls.length, 1)
  assert.equal(calls[0]?.url, '/api/reports/' + first.reportId + '/versions/1')
  assert.equal(calls[0]?.init.cache, 'no-store')
  assert.equal(calls[0]?.init.credentials, 'same-origin')
  assert.deepEqual(calls[0]?.init.headers, { 'X-Report-Task': first.taskId })
  key.value = next
  assert.ok(calls[0]?.init.signal?.aborted)
  const answer = (data: typeof first, days = 2) => Response.json({ success: true, data: {
    ...data, report: synthetic(1, 1, false, days),
  } })
  replies[1]!(answer(first))
  await flush()
  assert.ok(loader.failed.value)
  assert.equal(loader.report.value, undefined)
  const retry = loader.load()
  replies[2]!(new Response(null, { status: 404 }))
  await retry
  assert.equal(checks, 1)
  const last = loader.load()
  replies[3]!(answer(next))
  await last
  replies[0]!(answer(first, 1))
  await flush()
  assert.equal(loader.failed.value, false)
  assert.equal(loader.report.value?.activeDays, 2)
  await loader.load()
  assert.equal(calls.length, 4)
  key.value = undefined
  assert.equal(loader.report.value, undefined)
})
