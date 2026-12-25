import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { effectScope, shallowRef } from 'vue'
import type { Overview } from '../app/composables/useReportAccess.ts'
import { useReportLink } from '../app/composables/useReportLink.ts'
import { shareLink } from '../shared/wrapped/sharing.ts'

function setup(t: TestContext) {
  const link = shareLink(crypto.randomUUID())
  const initial: Overview = {
    ...link, views: 0, likes: 0, reportId: crypto.randomUUID(), isPublic: false, year: 2026, agent: 'codex', tasks: [],
    current: { version: 10, reportVersion: 1, taskId: crypto.randomUUID() }, activeDays: 4, totalTokens: 42, deleting: false,
  }
  const reports = shallowRef([initial])
  const responses: unknown[] = []
  const requests: unknown[] = []
  const copied: string[] = []
  const messages: string[] = []
  const clipboard = { writeText: async (text: string) => { copied.push(text) } }
  const fetch = async (url: string, options: RequestInit) => {
    assert.equal(url, '/api/reports/' + initial.reportId + '/sharing')
    assert.equal(options.cache, 'no-store')
    requests.push(options.body ? JSON.parse(String(options.body)) : 'GET')
    const data = await responses.shift()
    return Response.json({ success: true, data })
  }
  function mock(target: object, key: string, value: unknown) {
    const previous = Object.getOwnPropertyDescriptor(target, key)
    Object.defineProperty(target, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(target, key, previous)
      else Reflect.deleteProperty(target, key)
    })
  }
  mock(globalThis, 'fetch', fetch)
  mock(navigator, 'clipboard', clipboard)
  const scope = effectScope()
  const state = scope.run(() => useReportLink(reports, title => messages.push(title)))!
  t.after(() => scope.stop())
  return { ...state, reports, initial, link, responses, requests, copied, clipboard, messages, mock }
}

test('T02: public state survives clipboard denial and copy retries never publish twice', async (t) => {
  const s = setup(t)
  const copy = s.clipboard.writeText
  s.clipboard.writeText = async () => { throw new Error('denied') }
  s.responses.push({ ...s.link, isPublic: true }, { ...s.link, isPublic: false })
  await s.changeSharing(s.initial, true)
  assert.equal(s.reports.value[0]!.isPublic, true)
  assert.match(s.messages[0]!, /public.*manually/)
  s.clipboard.writeText = copy
  await s.changeSharing(s.reports.value[0]!, true)
  assert.deepEqual(s.copied, [s.link.shareUrl])
  assert.equal(s.messages[1], 'Link copied!')
  await s.changeSharing(s.reports.value[0]!, false)
  assert.equal(s.messages.at(-1), 'Sharing stopped.')
  assert.equal(s.reports.value[0]!.isPublic, false)
  assert.deepEqual(s.requests, [{ isPublic: true, version: 10 }, { isPublic: false, version: 10 }])
})

test('WebKit clipboard starts in the click and receives the URL only after the server confirms', async (t) => {
  const s = setup(t)
  const response = Promise.withResolvers<unknown>()
  s.responses.push(response.promise)
  let started = false
  s.mock(globalThis, 'ClipboardItem', class {
    data: Record<string, Promise<Blob>>
    constructor(data: Record<string, Promise<Blob>>) { this.data = data }
  })
  s.mock(navigator, 'clipboard', { write: async ([item]: { data: Record<string, Promise<Blob>> }[]) => {
    started = true
    s.copied.push(await (await item!.data['text/plain']!).text())
  } })
  const pending = s.changeSharing(s.initial, true)
  assert.ok(started)
  assert.deepEqual(s.copied, [])
  await s.changeSharing(s.initial, true)
  response.resolve({ ...s.link, isPublic: true })
  await pending
  assert.equal(s.requests.length, 1)
  assert.deepEqual(s.copied, [s.link.shareUrl])
})

test('drafts, wrong links and responses after logout cannot populate the clipboard', async (t) => {
  const s = setup(t)
  const draft = { ...s.initial, current: null }
  s.reports.value = [draft]
  await s.changeSharing(draft, true)
  assert.equal(s.requests.length, 0)
  s.reports.value = [s.initial]
  s.responses.push({ ...s.link, isPublic: true, shareUrl: 'https://example.org/' })
  await s.changeSharing(s.initial, true)
  assert.equal(s.reports.value[0]!.isPublic, false)
  const late = Promise.withResolvers<unknown>()
  s.responses.push(late.promise)
  const pending = s.changeSharing(s.initial, true)
  s.reports.value = []
  late.resolve({ ...s.link, isPublic: true })
  await pending
  assert.deepEqual(s.copied, [])
  assert.deepEqual(s.reports.value, [])
})

test('owner reviews a specific text before publishing and closing clears the review', async (t) => {
  const s = setup(t)
  const report = { ...s.initial, isPublic: true }
  s.reports.value = [report]
  const letter = { id: crypto.randomUUID(), digest: 'a'.repeat(64), agent: 'codex', isPublic: false, outlook: 'Tomorrow.' }
  s.responses.push({ version: 10, letters: [letter] }, { letter: { id: letter.id, isPublic: true, version: 10 } })
  await s.reviewLetters(report)
  await s.changeLetter(report, s.review.value!.letters[0]!)
  assert.deepEqual(s.requests, ['GET', { letter: { id: letter.id, digest: letter.digest, version: 10, isPublic: true } }])
  assert.equal(s.review.value?.letters[0]?.isPublic, true)
  s.reports.value = []
  assert.equal(s.review.value, undefined)
})
