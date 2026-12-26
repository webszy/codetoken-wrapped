import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { settings as S } from '../src/config.mjs'
const cached =
  homedir() +
  '/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell'
export const start = () =>
  chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || (existsSync(cached) ? cached : undefined),
    args: ['--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  })
export async function open(browser, path) {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(S.origin)) throw Error('Local capture only')
  const page = await browser.newPage({
    viewport: S.desktop,
    deviceScaleFactor: S.density,
    reducedMotion: 'no-preference',
    permissions: ['clipboard-write', 'clipboard-read'],
    locale: 'en-US',
  })
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.url().startsWith(S.origin + '/') && (req.method() === 'GET' || req.method() === 'HEAD'))
      return route.continue()
    return route.abort()
  })
  await page.addInitScript(() => {
    let next = 0,
      now = 100,
      seed = 7172
    const queue = new Map(),
      animations = new WeakMap()
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    performance.now = () => now
    window.requestAnimationFrame = (fn) => {
      queue.set(++next, fn)
      return next
    }
    window.cancelAnimationFrame = (id) => queue.delete(id)
    window.advance = async (delta) => {
      now += delta
      const jobs = [...queue]
      for (const [id, fn] of jobs) if (queue.delete(id)) fn(now)
      await Promise.resolve()
      document.body.offsetHeight
      for (const a of document.getAnimations()) {
        if (!animations.has(a)) {
          animations.set(a, now)
          a.pause()
        }
        const elapsed = now - animations.get(a)
        if (elapsed >= a.effect.getComputedTiming().endTime) {
          if (a.playState !== 'finished') a.finish()
        } else a.currentTime = elapsed
      }
    }
  })
  page.on('pageerror', (e) => console.warn('Browser:', e.message.slice(0, 100)))
  await page.goto(S.origin + path, { waitUntil: 'load' })
  await page.addStyleTag({
    content:
      '#nuxt-devtools-container,nuxt-devtools,#__nuxt-devtools__,#nuxt-loading-indicator {display:none!important}',
  })
  await page.waitForFunction(
    path === '/'
      ? () => document.querySelector('.aster-rain')?.width > 500
      : () => document.querySelector('.open'),
    null,
    { polling: 100, timeout: 30000 },
  )
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].filter((i) => i.currentSrc).map((i) => i.decode().catch(() => {})))
    await window.advance(0)
  })
  const cdp = await page.context().newCDPSession(page)
  const shot = async (x, y, width, height, scale) =>
    Buffer.from(
      (
        await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 97,
          optimizeForSpeed: true,
          fromSurface: true,
          captureBeyondViewport: false,
          clip: { x, y, width, height, scale },
        })
      ).data,
      'base64',
    )
  return { page, shot, step: (dt = 1000 / S.fps) => page.evaluate((t) => window.advance(t), dt) }
}
