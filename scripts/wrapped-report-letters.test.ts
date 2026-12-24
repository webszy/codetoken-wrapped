import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as flush } from 'node:timers/promises'
import { effectScope, ref } from 'vue'
import { readLetters, useReportLetters } from '../app/composables/useReportLetters.ts'
import { letterProducts, type LetterProduct } from '../app/constants/letter-prompt.ts'
import { planReceivedLetters, takeWritingPass } from '../app/utils/report/letter-plan.ts'
import { sample } from './home/synthetic-letters.ts'

const key = { reportId: crypto.randomUUID(), taskId: crypto.randomUUID(), version: 3 }
const report = { year: 2026, through: '2026-11-30', companions: [...letterProducts] }
const ids = letterProducts.map(() => crypto.randomUUID())

function payload(received: LetterProduct[], pending = false) {
  const slots = letterProducts.map((agent, i) => {
    const { language, retrospective, outlook } = sample(agent)
    const has = received.includes(agent)
    return {
      agent, taskId: has || pending ? ids[i]! : null, tokenVersion: has || pending ? 1 : null,
      status: has ? 'received' as const : pending ? 'processing' as const : 'awaiting_letter' as const,
      canReplace: false, recoverable: false, letter: has ? { language, retrospective, outlook } : null,
    }
  }).reverse()
  return { reportId: key.reportId, version: key.version, year: report.year, slots, expected: 4, received: received.length }
}

test('zero through four received products have stable sheets, independent of delivery order', () => {
  for (let mask = 0; mask < 16; mask++) {
    const included = letterProducts.filter((_, i) => mask & (1 << i))
    const { letters, scope } = readLetters(payload(included), key, report)
    assert.deepEqual(letters.map(l => l.agent), included)
    assert.ok(scope.slots.every(slot => !('letter' in slot)))
    const sheets = planReceivedLetters(letters, text => text.split('\n'), 390)
    assert.equal(2 + sheets.length, 2 + included.length)
    for (const [i, sheet] of sheets.entries()) {
      const { retrospective, outlook, language } = sample(included[i]!)
      assert.equal(sheet.mode, i ? 'last' : 'only')
      assert.deepEqual(sheet.lines, [retrospective, outlook])
      assert.equal(sheet.letter.language, language)
      assert.equal(sheet.letter.date, report.through)
      assert.equal(sheet.count, 1)
    }
  }
})

test('only page three writes once per viewing, including reflow, previous, skip and Replay', () => {
  const { letters } = readLetters(payload(['claude', 'grok']), key, report)
  const pages = (width: number) => planReceivedLetters(letters, text => text.split('\n'), width)
  const seen = new Set<string>()
  const turn = (page: number, width = 390) => takeWritingPass(seen, true, page, pages(width)[page - 3])
  assert.equal(turn(4), false)
  assert.equal(turn(3), true)
  assert.equal(turn(3, 600), false)
  assert.equal(turn(4), false)
  assert.equal(turn(3), false)
  assert.equal(turn(5), false)
  seen.clear()
  assert.equal(turn(3), true)
  assert.equal(turn(4), false)
})

test('old reports, unknown or duplicate products and missing or unfinished bodies never produce sheets', () => {
  const data = payload(['grok', 'claude'])
  for (const invalid of [{ version: 4 }, { year: 2025 }, { reportId: crypto.randomUUID() }, { expected: 3 }]) {
    assert.throws(() => readLetters({ ...data, ...invalid }, key, report))
  }
  assert.throws(() => readLetters(data, key, { ...report, companions: ['codex'] }))
  assert.throws(() => readLetters({ ...data, slots: Array(4).fill(data.slots[0]) }, key, report))
  const missing = data.slots[0]!
  missing.letter!.retrospective = ' '
  assert.deepEqual(readLetters(data, key, report).letters.map(item => item.agent), ['claude'])
  const other = data.slots[2]!
  for (const status of ['failed', 'queued', 'processing', 'awaiting_letter'] as const) {
    const slots = data.slots.map(row => row === other ? { ...row, status } : row)
    assert.deepEqual(readLetters({ ...data, slots }, key, report).letters, [])
  }
})

test('confirmed multilingual text fits one writing area per author without dropping a character', () => {
  const messages = ['彼此'.repeat(99) + '。\n' + '一起'.repeat(99) + '！', 'One — 你好…\nL’année prochaine, on avance !',
    '今年もありがとう。\n来年もよろしく！', 'We learned together.\nKeep creating.']
  const letters = messages.map((message, i) => ({ message, agent: letterProducts[i]!, date: report.through }))
  for (const width of [320, 390, 600]) {
    const pages = planReceivedLetters(letters, (text, size) => {
      const chars = Math.floor(600 / size)
      return text.split('\n').flatMap(p => p.match(new RegExp(`.{1,${chars}}`, 'gu'))!)
    }, width)
    assert.equal(pages.length, 4)
    for (const page of pages) {
      assert.ok(page.lines.length * page.size * 1.32 <= 378)
      assert.equal(page.lines.join(''), page.letter.message.replace('\n', ''))
    }
  }
})

test('only an active collection polls, respects Retry-After and visibility, and preserves a viewing snapshot', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() })
  t.mock.method(Math, 'random', () => 0.5)
  const scope = effectScope()
  t.after(() => scope.stop())
  const collecting = ref(false)
  const visible = ref(true)
  const before = payload(['claude', 'grok'], true)
  const after = payload([...letterProducts])
  let reads = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/reports/' + key.reportId + '/letters')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.method, 'GET')
    assert.equal(init.credentials, 'same-origin')
    reads++
    if (reads === 3) return new Response(null, { status: 429, headers: { 'Retry-After': '60' } })
    return Response.json({ success: true, data: reads < 5 ? before : after })
  })
  const ui = scope.run(() => useReportLetters({ key, visible, recheck: () => assert.fail() }, report, collecting))!
  await flush()
  const snapshot = ui.latest.value!.letters
  t.mock.timers.tick(120000)
  assert.equal(reads, 1)
  collecting.value = true
  await flush()
  t.mock.timers.tick(5000)
  await flush()
  assert.equal(reads, 3)
  assert.ok(ui.error.value)
  collecting.value = false
  collecting.value = true
  t.mock.timers.tick(59999)
  assert.equal(reads, 3)
  visible.value = false
  t.mock.timers.tick(60000)
  assert.equal(reads, 3)
  visible.value = true
  await flush()
  assert.equal(reads, 4)
  t.mock.timers.tick(5000)
  await flush()
  t.mock.timers.tick(600000)
  assert.equal(reads, 5)
  assert.deepEqual(snapshot.map(item => item.agent), ['claude', 'grok'])
  assert.deepEqual(ui.latest.value!.letters.map(item => item.agent), letterProducts)
  await ui.copy('codex', 'replace')
  assert.equal(reads, 5)
})

test('mismatch rechecks the envelope, late responses cannot update a closed or disposed inbox', async (t) => {
  const scope = effectScope()
  const collecting = ref(false)
  const signals: AbortSignal[] = []
  const finish: ((r: Response) => void)[] = []
  let checks = 0
  t.mock.method(globalThis, 'fetch', (_: string, init: RequestInit) => {
    signals.push(init.signal!)
    return new Promise(resolve => finish.push(resolve))
  })
  const owner = { key, visible: ref(true), recheck: () => { checks++ } }
  const ui = scope.run(() => useReportLetters(owner, report, collecting))!
  const reply = (version: number) => Response.json({ success: true, data: { ...payload(['grok']), version } })
  finish[0]!(reply(key.version + 1))
  await flush()
  assert.equal(checks, 1)
  assert.equal(ui.latest.value, undefined)
  collecting.value = true
  collecting.value = false
  assert.ok(signals[1]?.aborted)
  finish[1]!(reply(key.version))
  await flush()
  assert.equal(ui.latest.value, undefined)
  collecting.value = true
  scope.stop()
  assert.ok(signals[2]?.aborted)
  finish[2]!(reply(key.version))
  await flush()
  assert.equal(ui.latest.value, undefined)
})
