import { start, open } from './browser.mjs'
import { settings as S, times as T, frame, jpg } from '../src/config.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { officialDemo } from '../../../../app/utils/report/official-demo.ts'
const browser = await start()
mkdirSync('recordings/open', { recursive: true })
try {
  const { page, shot, step } = await open(browser, S.demo)
  const { nickname, report } = officialDemo
  const text = await page.locator('.sheet .sr-only').first().textContent()
  const billion = (report.totalTokens / 1e9).toFixed(2)
  for (const s of [
    nickname,
    billion + 'B',
    report.identity.comment,
    report.activeDays + ' active days',
    report.sessions + ' sessions',
  ])
    assert(text.includes(s), s)
  writeFileSync(
    'recordings/demo.json',
    JSON.stringify({
      nickname,
      billion,
      level: report.identity.title,
      comment: report.identity.comment,
      observed: report.totalTokens,
    }),
  )
  await page.locator('.audio[aria-pressed=true]').evaluate((el) => el.click())
  await page.addStyleTag({ content: '.aster-brand, .reading-desk {visibility:hidden!important}' })
  for (let i = 0; i < 25; i++) await step(50)
  const start = frame(T.demo - 0.27),
    end = frame(T.report + 0.65)
  for (let f = start; f <= end; f++) {
    if (f === frame(T.unseal)) await page.mouse.click(620, 563)
    // The genuine 5.36s wax animation and CSS gild mask advance on one clock.
    const speed = f >= frame(T.unseal) ? (f < frame(15.21) ? 2.83 : 1.74) : 1
    await step((speed * 1000) / S.fps)
    writeFileSync(jpg('open', f), await shot(170, 0, 900, 1000, 1.6))
    if ((f - start) % 50 === 0) console.log('Open', f, start, end)
  }
  assert.equal(await page.locator('.letter').getAttribute('aria-hidden'), 'false')
  await page.addStyleTag({ content: '.reading-desk{visibility:visible!important}' })
  async function advance(n) {
    for (let i = 0; i < n; i++) await step(50)
  }
  async function save(name, fn) {
    const event = page.waitForEvent('download', { timeout: 18000 })
    await fn()
    await advance(12)
    const download = await event
    await download.saveAs('recordings/' + name + '.png')
    console.log('Saved', name)
  }
  await advance(16)
  await page.locator('.utility[title="Download"]').evaluate((el) => el.click())
  await advance(14)
  for (const [i, name] of ['annual', 'habits'].entries())
    await save(name, () =>
      page
        .locator('.exports button')
        .nth(i)
        .evaluate((el) => el.click()),
    )
  await page.keyboard.press('Escape')
  await advance(16)
  for (const n of [1, 2, 3]) {
    await page.keyboard.press('ArrowRight')
    await advance(28)
    if (n === 1) assert.equal(await page.locator('.sheet').getAttribute('aria-label'), 'Your Coding Habits')
    if (n === 2) await page.keyboard.press('Escape')
  }
  await save('keepsake', () =>
    page
      .locator('.closing button')
      .first()
      .evaluate((el) => el.click()),
  )
} finally {
  await browser.close()
}
