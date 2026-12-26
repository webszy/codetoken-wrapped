import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, ref } from 'vue'
import { usePromptTask } from '../app/composables/usePromptTask.ts'
import { analyticsConsentKey, readAnalyticsConsent, saveAnalyticsConsent } from '../app/utils/analytics/consent.ts'
import { campaignFields, eligible, pageFields, referrer } from '../app/utils/analytics/pages.ts'
import { connectAnalytics, observeTask, promptParams, track } from '../app/utils/analytics/events.ts'
import { products } from '../shared/wrapped/products.ts'

const site = 'https://wrapped.codetoken.cloud'
const testId = 'G-TEST091ABC'

test('analytics requires an explicit choice and clears only this tag’s cookies on withdrawal', (t) => {
  const values = new Map<string, string>()
  const cookies: string[] = []
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
  for (const [key, value] of Object.entries({
    localStorage: storage,
    document: { set cookie(cookie: string) { cookies.push(cookie) } },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }

  assert.equal(readAnalyticsConsent(), null)
  values.set(analyticsConsentKey, 'unknown')
  assert.equal(readAnalyticsConsent(), null)
  saveAnalyticsConsent(true, testId)
  assert.equal(readAnalyticsConsent(), true)
  assert.deepEqual(cookies, [])
  saveAnalyticsConsent(false, testId)
  assert.equal(readAnalyticsConsent(), false)
  assert.deepEqual(cookies.map(value => value.split('=')[0]), ['_ga', '_ga_TEST091ABC'])
  assert.ok(cookies.every(value => value.includes('Max-Age=0')))

  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('blocked') } })
  assert.equal(readAnalyticsConsent(), null)
  assert.doesNotThrow(() => saveAnalyticsConsent(false, testId))
})

test('T01, T02, T21: require an ID, explicit local debug and a non-preview client', () => {
  for (const bad of ['', 'G-', 'G-ABC?email=x', 'G-TEST\n', 'UA-1234']) assert.equal(eligible(bad, true, false, 'Chrome'), false)
  assert.equal(eligible(testId, false, true, 'Chrome'), false)
  assert.ok(eligible(testId, true, true, 'Chrome'))
  assert.ok(eligible(testId, false, false, 'Chrome'))
  for (const bot of ['Twitterbot', 'facebookexternalhit', 'Googlebot', 'Discordbot', 'Slackbot', 'curl/8', 'WhatsApp']) {
    assert.equal(eligible(testId, true, false, bot), false)
  }
})

test('T03–04, T16, T18: all routes use a fixed title, path and referrer', () => {
  const id = crypto.randomUUID()
  const previous = referrer(site + '/report/' + id + '?q=secret', site)
  assert.equal(previous, site + '/report/public')
  assert.equal(referrer('https://github.com/private/secret?q=x#email', site), 'https://github.com/')
  assert.equal(referrer('https://private.example.org/' + id, site), '')
  assert.equal(referrer('file:///private/secret', site), '')
  for (const [path, type, normalized] of [
    ['/', 'home', '/'], ['/terms', 'terms', '/terms'], ['/privacy', 'privacy', '/privacy'],
    ['/report/2026', 'legacy_demo', '/report/2026'], ['/report/2026?task=' + id + '&version=9', 'private_report', '/report/private'],
    ['/report/WalterAIBuilder', 'official_demo', '/report/WalterAIBuilder'],
    ['/report/' + id, 'public_report', '/report/public'], ['/report/' + id + '?task=bad', 'not_found', '/404'],
    ['/secret/' + id, 'not_found', '/404'],
  ] as const) {
    const page = pageFields(new URL(site + path + '#secret'), previous)
    assert.equal(page.page_type, type)
    assert.equal(page.page_location, site + normalized)
    assert.equal(page.page_path, normalized)
    assert.ok(!JSON.stringify(page).includes(id))
    assert.ok(!JSON.stringify(page).includes('secret'))
  }
  assert.equal(pageFields(new URL(site + '/report/' + id), previous, true).page_type, 'not_found')
})

test('T17–18: bounded UTM vocabulary preserves campaign dimensions and rejects arbitrary values', () => {
  for (const source of ['x', 'youtube', 'github', 'reddit', 'producthunt', 'discord']) {
    const query = new URLSearchParams('utm_source=' + source + '&utm_medium=social&utm_campaign=wrapped_2026_launch&utm_content=hero&utm_term=codex&task=secret')
    assert.deepEqual(campaignFields(query), {
      campaign_source: source, campaign_medium: 'social', campaign_name: 'wrapped_2026_launch', campaign_content: 'hero', campaign_term: 'codex',
    })
  }
  for (const value of [crypto.randomUUID(), 'user_1234', 'name@example.com', 'hello world', 'a'.repeat(49), 'ctw1_' + 'f'.repeat(64), 'x&utm_source=github']) {
    assert.deepEqual(campaignFields(new URLSearchParams('utm_source=' + value)), {})
  }
})

test('T05–08, T18–20: closed event and parameter vocabulary, modes, isolated failures', (t) => {
  const received: object[] = []
  connectAnalytics((name, params) => received.push({ name, params }))
  t.after(() => connectAnalytics())
  for (const agent of products) {
    for (const [mode, expected] of [['collect', 'collect_only'], ['upload', 'upload_only'], ['full', 'full_workflow']] as const) {
      track('copy_prompt', promptParams(agent, mode))
      assert.deepEqual(received.pop(), {
        name: 'copy_prompt', params: { agent, workflow_mode: expected, report_year: 2026, auth_state: mode === 'collect' ? 'anonymous' : 'signed_in' },
      })
    }
  }
  track('leak_name' as never)
  track('report_view', {
    agent: 'all', report_year: 1234, page_number: 1000, auth_state: 'user_private', result: 'private',
    workflow_mode: 'secret', report_type: 'letter', error_category: 'Error: secret', entry_point: 'file:///secret',
    page_location: site + '/secret', page_title: 'username', taskId: crypto.randomUUID(), prompt: 'secret', totalTokens: 234,
  } as never)
  assert.deepEqual(received, [{ name: 'report_view', params: {} }])
  connectAnalytics(() => { throw new Error('blocked') })
  assert.doesNotThrow(() => track('report_download'))
})

test('T10–11, T22: one observation per task outcome, no pre-consent replay or IDs', async (t) => {
  const id = crypto.randomUUID()
  const values = new Map<string, string>()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key), setItem: (key: string, value: string) => values.set(key, value),
  } })
  t.after(() => {
    connectAnalytics()
    if (old) Object.defineProperty(globalThis, 'sessionStorage', old)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  })
  const records: unknown[] = []
  observeTask(crypto.randomUUID(), 'ready', 'codex', 'homepage')
  connectAnalytics((event, data) => records.push([event, data]))
  for (const status of ['checking', 'queued', 'retry', 'processing', 'superseded', 'expired', 'ready', 'ready']) {
    observeTask(id, status, 'claude', 'envelope')
  }
  observeTask(id, 'ready', 'claude', 'management')
  const failed = crypto.randomUUID()
  observeTask(failed, 'failed', 'all', 'homepage')
  observeTask(failed, 'failed', 'all', 'envelope')
  await t.waitFor(() => assert.equal(records.length, 2))
  assert.equal(values.size, 2)
  const raw = JSON.stringify([records, [...values]])
  for (const key of [id, failed, 'all']) assert.ok(!raw.includes(key))
  for (const event of ['report_ready_view', 'report_generation_failed']) assert.ok(raw.includes(event))
})

test('T06–11: task issuance is distinct from reuse, status reads and explicit regeneration', async (t) => {
  const names: string[] = []
  connectAnalytics(name => names.push(name))
  const scope = effectScope()
  t.after(() => { scope.stop(); connectAnalytics() })
  const state = scope.run(() => usePromptTask(ref('codex' as const), ref('synthetic')))!
  const reportId = crypto.randomUUID()
  const task = {
    reportId, taskId: crypto.randomUUID(), year: 2026, agent: 'codex', status: 'awaiting_upload', tokenVersion: 1,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  }
  const issued = { ...task, reused: false, submissionToken: 'ctw1_' + 'f'.repeat(64) }
  const responses = [[503, {}], [200, { ...task, reused: true }], [200, task], [201, issued], [200, task], [201, { ...issued, taskId: crypto.randomUUID() }]] as const
  let i = 0
  t.mock.method(globalThis, 'fetch', async () => {
    const [status, data] = responses[i++]!
    return Response.json({ success: true, data }, { status })
  })
  await state.prepare()
  await state.prepare()
  assert.deepEqual(names, [])
  state.reset()
  await state.prepare()
  await state.prepare()
  state.selectReport(reportId)
  await state.prepare()
  assert.deepEqual(names, ['report_create', 'report_regenerate'])
  assert.equal(i, responses.length)
})
