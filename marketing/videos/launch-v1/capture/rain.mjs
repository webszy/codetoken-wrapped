import { start, open } from './browser.mjs'
import { settings as S, times as T, frame, jpg } from '../src/config.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
const browser = await start()
try {
  const { page } = await open(browser, '/')
  mkdirSync('recordings/rain', { recursive: true })
  const count = frame(T.demo + 0.6) + frame(S.duration - T.full + 0.2)
  for (let f = 0; f < count; f++) {
    const agent = T.switch.map(frame).indexOf(f)
    if (agent >= 0)
      await page
        .locator('.agent-selector label')
        .nth([1, 2, 3, 0][agent])
        .evaluate((el) => el.click())
    const data = await page.evaluate(
      async ({ f, rate }) => {
        const source = document.querySelector('.aster-rain')
        if (!window.plate) {
          window.plate = document.createElement('canvas')
          window.plate.width = source.width
          window.plate.height = source.height
        }
        const plate = window.plate
        // Preserve both desktop keyword lanes for the portrait crop.
        const ctx = plate.getContext('2d', { alpha: false })
        const speed = f < rate ? 1 + 2 * (1 - f / rate) ** 2 : 1
        await window.advance((1000 * speed) / rate)
        ctx.fillStyle = '#050819'
        ctx.fillRect(0, 0, plate.width, plate.height)
        ctx.drawImage(source, 0, 0)
        return plate.toDataURL('image/jpeg', 0.951).split(',')[1]
      },
      { f, rate: S.fps },
    )
    writeFileSync(jpg('rain', f), Buffer.from(data, 'base64'))
    if (f % 120 === 0) console.log('Canvas', f, count)
  }
} finally {
  await browser.close()
}
