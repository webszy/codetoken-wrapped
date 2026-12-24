import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joinEnvelopePoll } from '../app/utils/envelope-poll.ts'

test('only one poller per owner and task, queued takeover, minimal state and no broadcast unlock', async (t) => {
  const messages: unknown[] = []
  const channels = new Set<Channel>()
  class Channel {
    name: string
    onmessage?: (event: { data: unknown }) => void
    constructor(name: string) { this.name = name; channels.add(this) }
    close() { channels.delete(this) }
    postMessage(data: unknown) {
      messages.push(data)
      for (const peer of channels) if (peer !== this && peer.name === this.name) peer.onmessage?.({ data })
    }
  }
  const queues = new Map<string, Promise<void>>()
  let joined = Promise.withResolvers<boolean>()
  const request = (name: string, { signal }: { signal: AbortSignal }, enter: () => Promise<void>) => {
    const prior = queues.get(name) ?? Promise.resolve()
    const next = prior.then(() => { if (!signal.aborted) return enter() })
    queues.set(name, next)
    joined.resolve(true)
    return next
  }
  Object.assign(globalThis, { window: { BroadcastChannel: Channel, navigator: { locks: { request } } } })
  t.after(() => { Reflect.deleteProperty(globalThis, 'window') })
  const schedules: string[] = []
  const hints: unknown[] = []
  async function tab(name: string, owner = 'owner-a', task = 'task-one') {
    joined = Promise.withResolvers<boolean>()
    const poll = joinEnvelopePoll(owner, task, 5000, () => schedules.push(name),
      (state, retryAt) => hints.push([name, state, retryAt]), () => hints.push([name, 'verify']))
    t.after(poll.close)
    await joined.promise
    return poll
  }
  const first = await tab('first')
  const leaving = await tab('leaving')
  const next = await tab('next')
  await tab('different owner', 'owner-b')
  await tab('different task', 'owner-a', 'task-two')
  assert.deepEqual(schedules, ['first', 'different owner', 'different task'])
  assert.equal(queues.size, 3)
  for (const key of queues.keys()) assert.match(key, /^wrapped:poll:[a-f0-9]{64}$/)
  leaving.close()
  next.send('recheck')
  first.send({ state: 'processing', retryAt: 0 })
  assert.deepEqual(messages, [{ state: 'processing', retryAt: 0 }])
  const forged = new Channel([...queues.keys()][0]!)
  forged.postMessage({ state: 'ready', retryAt: 0, version: 9 })
  forged.close()
  assert.deepEqual(hints, [['next', 'processing', 0]])
  first.send('recheck')
  assert.deepEqual(hints.at(-1), ['next', 'verify'])
  first.close()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(schedules, ['first', 'different owner', 'different task', 'next'])
  next.close()
  assert.equal(channels.size, 2)
})

test('missing locks or rejected lock requests leave the local polling timer active', async (t) => {
  t.after(() => { Reflect.deleteProperty(globalThis, 'window') })
  for (const locks of [undefined, { request: () => Promise.reject(new Error('denied')) }]) {
    Object.assign(globalThis, { window: { BroadcastChannel, navigator: { locks } } })
    const timer = Promise.withResolvers<number>()
    const poll = joinEnvelopePoll('owner', 'task', 5000, timer.resolve, assert.fail, assert.fail)
    t.after(poll.close)
    const delay = await timer.promise
    assert.ok(delay >= 0 && delay <= 5000)
    poll.close()
  }
})
