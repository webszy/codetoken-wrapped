import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { settings as S } from '../src/config.mjs'

const browser = await chromium.launch({
  channel: process.env.PLAYBACK_BROWSER || 'chrome',
  args: ['--mute-audio'],
})
try {
  const tab = await browser.newPage({ viewport: { width: 390, height: 488 }, deviceScaleFactor: 1 })
  const movie = pathToFileURL(resolve(S.outputDir, S.file + '.mp4'))
  mkdirSync(S.previewDir, { recursive: true })
  const html = join(S.previewDir, 'mobile-playback.html')
  writeFileSync(
    html,
    '<!DOCTYPE html><meta charset="utf-8"><title>CodeToken Wrapped</title><style>body{margin:0;background:#030814}video{width:390px;display:block}</style><video src="' +
      movie.href +
      '" playsinline preload="auto"></video>',
  )
  await tab.goto(pathToFileURL(resolve(html)).href)
  const result = await tab.evaluate(async () => {
    const v = document.querySelector('video')
    const errors = []
    const time = performance.now()
    const ended = new Promise((ok, no) => {
      v.onended = ok
      v.onerror = () => no(Error(v.error?.message || 'Playback error'))
      setTimeout(() => no(Error('Playback timed out')), 42000)
    })
    v.onstalled = () => errors.push(v.currentTime)
    await v.play()
    await ended
    const q = v.getVideoPlaybackQuality()
    const { width, height } = v.getBoundingClientRect()
    return {
      width,
      height,
      native: [v.videoWidth, v.videoHeight],
      duration: v.duration,
      ended: v.ended,
      elapsed: (performance.now() - time) / 1000,
      total: q.totalVideoFrames,
      dropped: q.droppedVideoFrames,
      stalls: errors,
    }
  })
  console.log(result)
  await tab.screenshot({ path: join(S.previewDir, 'browser-end.png') })
  writeFileSync(join(S.outputDir, 'playback.json'), JSON.stringify(result, null, 2) + '\n')
  if (!result.ended || result.width !== 390 || Math.abs(result.duration - S.duration) > 0.1)
    process.exitCode = 1
} finally {
  await browser.close()
}
