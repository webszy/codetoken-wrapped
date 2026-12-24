// Optional browser integration test. Run with Playwright + Chromium available on the test host.
// Serve the actual Vue composable and synthetic responses on a random loopback port.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { build } from 'esbuild'

const { chromium } = createRequire(import.meta.url)('playwright')
const js = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import { ref, effectScope } from 'vue'
    import { useEnvelopeTask } from './app/composables/useEnvelopeTask.ts'
    const args = new URLSearchParams(location.search)
    const session = ref('private-session-' + crypto.randomUUID())
    const owner = ref(args.get('owner'))
    const visible = ref(!document.hidden)
    document.onvisibilitychange = () => { visible.value = !document.hidden }
    const scope = effectScope()
    const gate = scope.run(() => useEnvelopeTask(ref(args.get('id')), session, visible, () => {}, undefined, owner))
    window.tab = { gate, session, owner, visible }
  ` },
  bundle: true, platform: 'browser', write: false, define: { 'process.env.NODE_ENV': '"production"' },
})
const tasks = new Map()
const server = createServer((req, res) => {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.url.startsWith('/?')) {
    res.setHeader('Content-Type', 'text/html')
    return res.end('<script src="/client.js"></script>')
  }
  if (req.url === '/client.js') {
    res.setHeader('Content-Type', 'text/javascript')
    return res.end(js.outputFiles[0].contents)
  }
  const task = tasks.get(req.url.split('/').at(-1))
  if (!task) { res.writeHead(404); return res.end() }
  task.requests++
  if (task.drop) { req.socket.destroy(); return }
  if (task.error) { res.writeHead(task.error); return res.end() }
  res.setHeader('Content-Type', 'application/json')
  const ready = task.status === 'ready'
  res.end(JSON.stringify({ success: true, data: { taskId: task.id, reportId: task.report, year: 2026,
    status: task.status, version: ready ? 1 : null, isCurrent: ready, canCancel: false, recoverable: false } }))
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
function task() {
  const value = { id: crypto.randomUUID(), report: crypto.randomUUID(), status: 'queued', requests: 0 }
  tasks.set(value.id, value)
  return value
}
const baseline = process.argv.includes('--baseline')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  console.log('Chromium', browser.version())
  const context = await browser.newContext()
  const errors = []
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)))
  const wait = (page, state) => page.waitForFunction(s => window.tab?.gate.state.value === s, state, { timeout: 10000 })
  async function open(t, owner = 'user-one', fallback = false) {
    const page = await context.newPage()
    await page.addInitScript((disabled) => {
      if (disabled) Object.defineProperty(window, 'BroadcastChannel', { value: undefined })
      window.sent = []
      if (!disabled) {
        const send = BroadcastChannel.prototype.postMessage
        BroadcastChannel.prototype.postMessage = function (data) {
          window.sent.push([this.name, data])
          return send.call(this, data)
        }
      }
    }, fallback)
    await page.goto(origin + '/?id=' + t.id + '&owner=' + owner)
    await wait(page, 'queued')
    assert.ok(await page.evaluate(() => !document.hidden && !!navigator.locks))
    return page
  }
  const a = task(), b = task(), c = task(), d = task()
  const [a1, a2, b1, b2, b3, c1, c2, d1, d2] = await Promise.all([
    open(a), open(a), open(b), open(b), open(b), open(c), open(c, 'user-two'),
    open(d, 'user-one', true), open(d, 'user-one', true),
  ])
  const counts = () => [a, b, c, d].map(t => t.requests)
  assert.deepEqual(counts(), [2, 3, 2, 2])
  await delay(6600)
  console.log('6.6s totals: 2 tabs, 3 tabs, separate accounts, fallback', counts())
  assert.deepEqual(counts(), baseline ? [4, 6, 4, 4] : [3, 4, 4, 4])
  await delay(5100)
  console.log('11.7s totals over two rounds', counts())
  assert.deepEqual(counts(), baseline ? [6, 9, 6, 6] : [4, 5, 6, 6])
  if (!baseline) {
    const leader = async pages => {
      const flags = await Promise.all(pages.map(page => page.evaluate(() => window.sent.length > 0)))
      assert.equal(flags.filter(Boolean).length, 1)
      return pages[flags.indexOf(true)]
    }
    const first = await leader([a1, a2])
    const second = first === a1 ? a2 : a1
    const group = [b1, b2, b3]
    const owner = await leader(group)
    const records = await owner.evaluate(() => window.sent)
    assert.doesNotMatch(JSON.stringify(records), /private-session|user-one|submissionToken|reportId|report_json|letter/i)
    // A forged terminal hint can only request a new owner read. It cannot unlock.
    await owner.evaluate(([name]) => {
      const sender = new BroadcastChannel(name)
      sender.postMessage({ state: 'ready', reportId: 'forged', version: 1 })
      sender.close()
    }, records[0])
    await delay(200)
    for (const page of group) assert.equal(await page.evaluate(() => window.tab.gate.confirmed.value), undefined)
    a.status = 'processing'
    b.status = 'processing'
    await first.close()
    await owner.evaluate(() => { window.tab.visible.value = false })
    await Promise.all([wait(second, 'processing'), ...group.filter(p => p !== owner).map(p => wait(p, 'processing'))])
    assert.deepEqual(counts().slice(0, 2), [5, 6])
    console.log('takeover after close / hidden', counts().slice(0, 2))
    await owner.evaluate(() => { window.tab.visible.value = true })
    await wait(owner, 'processing')
    await Promise.all([c1, c2].map(p => p.evaluate(() => { window.tab.session.value = null })))
    await d1.close()
    await d2.close()
    const loggedOut = c.requests
    const before = counts()
    a.drop = true
    b.status = 'ready'
    await Promise.all([wait(second, 'retry'), ...group.map(p => wait(p, 'ready'))])
    assert.equal(b.requests - before[1], 3)
    for (const page of group) assert.equal(await page.evaluate(() => window.tab.gate.confirmed.value.reportId), b.report)
    const terminal = b.requests
    a.drop = false
    a.status = 'ready'
    await wait(second, 'ready')
    await delay(6100)
    assert.equal(c.requests, loggedOut)
    assert.equal(b.requests, terminal)
    console.log('ready verified in all tabs, terminal stop, network recovery, logout', counts())
    await c1.evaluate(() => { window.tab.owner.value = 'user-new'; window.tab.session.value = 'replacement' })
    await wait(c1, 'queued')
    assert.equal(c.requests, loggedOut + 1)
    assert.equal(await c2.evaluate(() => window.tab.gate.state.value), 'signedOut')

    await Promise.all(group.map(page => page.evaluate(async () => {
      const { gate } = window.tab
      await gate.tryOpen(() => { window.openedKey = gate.confirmed.value })
    })))
    b.error = 503
    await Promise.all(group.map(page => page.evaluate(() => window.tab.gate.refresh())))
    for (const page of group) {
      await wait(page, 'retry')
      assert.ok(await page.evaluate(() => window.tab.gate.reconnecting.value
        && window.openedKey && window.openedKey === window.tab.gate.confirmed.value))
    }
    await b1.evaluate(() => { window.tab.session.value = null })
    await b2.evaluate(() => { window.tab.owner.value = 'another-owner' })
    for (const page of [b1, b2]) assert.equal(await page.evaluate(() => window.tab.gate.confirmed.value), undefined)
    await b3.evaluate(() => { window.tab.visible.value = false })
    await c1.evaluate((id) => {
      const manager = new BroadcastChannel('wrapped:report-deletion')
      manager.postMessage(id)
      manager.close()
    }, b.report)
    await b3.waitForFunction(() => !window.tab.gate.confirmed.value)
    b.error = 404
    await b3.evaluate(() => { window.tab.visible.value = true })
    await wait(b3, 'unavailable')
    console.log('verified book retained on 503 and evicted on logout, account switch and cross-tab deletion')
  }
  assert.deepEqual(errors, [])
}
finally {
  await browser?.close()
  server.close()
}
