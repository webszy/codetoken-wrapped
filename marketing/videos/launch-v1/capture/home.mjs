import { start, open } from './browser.mjs'
import { settings as S, times as T, frame, jpg } from '../src/config.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const browser = await start()
const marks = {}
mkdirSync('recordings/home', { recursive: true })
try {
  const { page, shot, step } = await open(browser, '/')
  // Keep the two second Copied state on the movie clock while screenshots encode.
  await page.evaluate(() => {
    const timer = window.setTimeout
    window.setTimeout = (fn, ms, ...args) => {
      if (ms !== 2000) return timer(fn, ms, ...args)
      const end = performance.now() + ms
      const next = (t) => (t < end ? requestAnimationFrame(next) : fn(...args))
      return requestAnimationFrame(next)
    }
  })
  const agents = page.locator('.agent-selector label')
  assert.deepEqual(await agents.allTextContents(), ['Codex', 'Claude', 'Antigravity', 'Grok'])
  const demo = page.locator('.featured-report')
  assert.equal(await demo.getAttribute('href'), S.demo)
  const center = async (el, dx = 0, dy = 0) => {
    const { x, y, width: w, height: h } = await el.boundingBox({ timeout: 2000 })
    const introY = await el.evaluate(
      (e) => new DOMMatrix(getComputedStyle(e.closest('[data-reveal]')).transform).m42,
    )
    return [x + w / 2 + dx, y + h / 2 + dy - introY]
  }
  const points = [
    [T.agents - 0.24, 877, 640],
    [T.agents + 0.12, 731, 540],
    ...(await Promise.all(
      [1, 2, 3, 0].flatMap((i, j) =>
        [T.switch[j] - 0.07, T.switch[j] + 0.15].map(async (t) => [
          t,
          ...(await center(agents.nth(i), 5, 6)),
        ]),
      ),
    )),
    [T.prompt, 514, 504],
    [T.copy - 0.12, ...(await center(page.locator('.copy-button'), 30, 11))],
    [T.copy + 0.06, 664, 623],
    [T.agree - 0.07, 711, 649],
    [T.agree + 0.08, 711, 649],
    [12.56, 736, 660],
    [13.08, ...(await center(demo, 105, 9))],
    [T.demo, 725, 744],
  ]
  function position(t) {
    let i = points.findIndex((p) => p[0] >= t)
    if (i <= 0) return points[i === 0 ? 0 : points.length - 1].slice(1)
    const [a, x, y] = points[i - 1],
      [b, u, v] = points[i]
    const k = (t - a) / (b - a),
      h = k * k * (3 - 2 * k),
      curve = Math.sin(Math.PI * h)
    return [x + (u - x) * h + (v - y) * 0.12 * curve, y + (v - y) * h - (u - x) * 0.13 * curve]
  }
  const start = frame(T.home - 0.15),
    end = frame(T.demo + 0.18)
  for (let f = start; f <= end; f++) {
    const t = f / S.fps
    const [x, y] = position(t)
    if (t >= points[0][0]) await page.mouse.move(x, y)
    const i = T.switch.map(frame).indexOf(f)
    if (i !== -1 || f === frame(T.copy) || f === frame(T.agree)) {
      await page.mouse.down()
      await page.mouse.up()
      if (i !== -1)
        assert.equal(
          await page
            .locator('.agent-selector [role=radio]')
            .nth([1, 2, 3, 0][i])
            .getAttribute('aria-checked', { timeout: 1500 }),
          'true',
        )
    }
    if (f === frame(T.demo - 0.07)) {
      const popup = page.waitForEvent('popup', { timeout: 12000 })
      await page.mouse.click(x, y)
      const dest = await popup
      assert.equal(dest.url(), S.origin + S.demo)
      await dest.close()
    }
    await step(((t < T.agents ? 2.42 : 1) * 1000) / S.fps)
    if (f === frame(T.agree) - 2)
      assert.match(await page.locator('[role=dialog]').innerText({ timeout: 1200 }), /Agree & Copy Prompt/)
    if (f === frame(T.agree + 0.3)) {
      assert.equal(await page.locator('.copy-label').textContent(), 'Copied')
      assert.ok(
        await page.evaluate(async () =>
          (await navigator.clipboard.readText()).startsWith(
            'Generate my 2026 Codex Wrapped with CodeToken Wrapped. Mode: Collect Only.',
          ),
        ),
      )
      console.log('Validated anonymous Codex copy and clipboard')
    }
    const clip =
      t < 7.9 ? [0, 108, 1240, 766, 1.4] : t < 11.51 ? [246, 406, 748, 290, 3] : [262, 247, 716, 598, 2.5]
    writeFileSync(jpg('home', f), await shot(...clip))
    marks[f] = { clip, cursor: [x, y] }
    if ((f - start) % 60 === 0) console.log('Home', f, start, end)
  }
  writeFileSync('recordings/home.json', JSON.stringify(marks))
} finally {
  await browser.close()
}
