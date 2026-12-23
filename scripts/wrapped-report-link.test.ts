import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { effectScope, ref } from 'vue'
import { useReportLink } from '../app/composables/useReportLink.ts'

const origin = 'https://wrapped.example'
const link = { path: '/r/stable', views: 43, likes: 0, isPublic: false }
const success = (data: unknown) => ({ success: true, data })

function setup(t: TestContext) {
  const requests: { url: string, body?: unknown }[] = []
  const responses: unknown[] = []
  const copied: string[] = []
  const messages: string[] = []
  const owner = ref<string>()
  const scope = effectScope()
  const clipboard = { writeText: async (url: string) => { copied.push(url) } }
  const fetch = async (url: string, options: { body?: unknown, cache: string }) => {
    assert.equal(options.cache, 'no-store')
    requests.push({ url, body: options.body })
    if (!responses.length) throw new Error('Unavailable')
    return responses.shift()
  }
  for (const [target, key, value] of [
    [globalThis, '$fetch', fetch], [globalThis, 'location', { origin }], [navigator, 'clipboard', clipboard],
  ] as const) {
    const previous = Object.getOwnPropertyDescriptor(target, key)
    Object.defineProperty(target, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(target, key, previous)
      else Reflect.deleteProperty(target, key)
    })
  }
  const state = scope.run(() => useReportLink(owner, title => messages.push(title)))!
  t.after(() => scope.stop())
  return { ...state, owner, messages, requests, responses, copied, clipboard }
}

test('no requests for guests, no link for drafts, late reads cannot cross accounts', async (t) => {
  const s = setup(t)
  assert.equal(s.requests.length, 0)
  s.responses.push(success(null))
  s.owner.value = 'first'
  await settle()
  assert.equal(s.status.value, 'ready')
  assert.equal(s.report.value, null)
  const late = Promise.withResolvers<unknown>()
  s.responses.push(late.promise, success(null))
  const refresh = s.refresh()
  s.owner.value = 'second'
  late.resolve(success(link))
  await refresh
  assert.equal(s.report.value, null)
  assert.equal(s.requests.length, 3)
})

test('each open reads fresh stats and visibility, stale responses and read failures cannot overwrite them', async (t) => {
  const s = setup(t)
  const late = Promise.withResolvers<unknown>()
  const latest = { ...link, views: 44, likes: 2, isPublic: true }
  s.responses.push(success(link), late.promise, success(latest))
  s.owner.value = 'owner'
  await settle()
  s.open.value = true
  assert.equal(s.status.value, 'loading')
  s.open.value = false
  s.open.value = true
  await settle()
  late.resolve(success(link))
  await settle()
  assert.deepEqual(s.report.value, latest)
  assert.deepEqual(s.requests.map(r => r.url), Array(3).fill('/api/reports/me'))
  await s.refresh()
  assert.equal(s.status.value, 'error')
  assert.deepEqual(s.report.value, latest)
  await s.changeSharing(false)
  assert.equal(s.requests.length, 4)
})

test('private report publishes once before copying, public share only copies, stop keeps path and counts', async (t) => {
  const s = setup(t)
  const publish = Promise.withResolvers<unknown>()
  s.responses.push(success(link), publish.promise, success(link))
  s.owner.value = 'owner'
  await settle()
  await s.changeSharing(false)
  const saving = s.changeSharing(true)
  await s.changeSharing(true)
  assert.equal(s.pending.value, 'share')
  assert.deepEqual(s.copied, [])
  publish.resolve(success({ ...link, isPublic: true }))
  await saving
  assert.equal(s.report.value?.isPublic, true)
  await s.changeSharing(true)
  await s.changeSharing(false)
  assert.deepEqual(s.requests.slice(1), [true, false].map(isPublic => ({
    url: '/api/reports/me/sharing', body: { isPublic },
  })))
  assert.deepEqual(s.report.value, link)
  assert.deepEqual(s.copied, [origin + link.path, origin + link.path])
  assert.deepEqual(s.messages, ['Link copied', 'Link copied', 'Sharing stopped'])
})

test('failed updates retain server state, failed copy does not undo successful publication', async (t) => {
  const s = setup(t)
  s.responses.push(success(link))
  s.owner.value = 'owner'
  await settle()
  await s.changeSharing(true)
  assert.deepEqual(s.report.value, link)
  assert.equal(s.pending.value, undefined)
  s.clipboard.writeText = async () => { throw new Error('Denied') }
  s.responses.push(success({ ...link, isPublic: true }))
  await s.changeSharing(true)
  await s.changeSharing(false)
  assert.equal(s.report.value?.isPublic, true)
  assert.deepEqual(s.copied, [])
  assert.deepEqual(s.messages, ['Could not share report', 'Report is public. Could not copy link.', 'Could not stop sharing'])
})

test('rejects unexpected paths, missing counters, mismatched mutations and old-session publications', async (t) => {
  const s = setup(t)
  const late = Promise.withResolvers<unknown>()
  s.responses.push(success({ ...link, path: '//example.com' }), success({ ...link, likes: undefined }),
    success(link), success(link), late.promise)
  s.owner.value = 'owner'
  await settle()
  assert.equal(s.status.value, 'error')
  await s.refresh()
  assert.equal(s.status.value, 'error')
  await s.refresh()
  await s.changeSharing(true)
  assert.equal(s.report.value?.isPublic, false)
  const publishing = s.changeSharing(true)
  s.owner.value = undefined
  late.resolve(success({ ...link, isPublic: true }))
  await publishing
  assert.equal(s.report.value, null)
  assert.deepEqual(s.copied, [])
})
