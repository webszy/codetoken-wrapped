import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { settings as S, times as T, frame, jpg } from '../src/config.mjs'
import { c, canvas, setup, layer, smooth, glow } from '../src/draw.mjs'
import { rain, hook, outro } from '../src/titles.mjs'
import { home } from '../src/product.mjs'
import { report } from '../src/report.mjs'

for (const path of [S.outputDir, S.previewDir + '/study']) mkdirSync(path, { recursive: true })
const base = S.outputDir + '/' + S.file
const preview = process.argv.includes('--preview')
const stills = [
  0, 0.5, 1, 2, 2.8, 4.6, 5.5, 6, 7, 7.7, 8, 8.55, 9.15, 9.8, 10.3, 10.83, 11.4, 11.9, 12.5, 13.03, 13.55, 14,
  14.59, 15, 15.55, 16, 16.55, 17.47, 18.35, 19.85, 20.9, 22, 23.13, 23.55, 24, 24.78, 26.5,
]
const capture = (name, i) => loadImage(jpg(name, i))
async function compose(f, cover = false) {
  const t = f / S.fps
  setup()
  const demo = smooth(t, T.demo - 0.11, T.demo + 0.12)
  const end = smooth(t, T.end - 0.19, T.end + 0.015)
  if (demo < 1 || end > 0) {
    const n = demo < 1 ? f : frame(T.demo + 0.33) + f - frame(T.full)
    rain(await capture('rain', n), t)
    if (t < T.home + 0.15) hook(t, cover)
    if (f >= frame(T.home - 0.15) && demo < 1) home(await capture('home', f), t, f)
  }
  if (demo > 0 && end < 1) {
    const img = t < T.report + 0.22 ? await capture('open', f) : null
    layer(demo * (1 - end), () => report(img, t))
  }
  if (end > 0) outro(t)
  for (const [time, col] of [
    [T.home, '#8fcfff'],
    [T.demo, '#f5cd96'],
    [T.habits, '#eac382'],
    [T.roast, '#eac382'],
    [T.end, '#8ddfff'],
  ]) {
    if (Math.abs(t - time) < 0.22)
      layer(0.29 * Math.exp(-((t - time) ** 2) / 0.006), () => glow(485, 666, 950, 1009, col + 'bf'))
  }
}
await compose(frame(1.88), true)
writeFileSync(base + '-cover.png', canvas.toBuffer('image/png'))
if (preview) {
  const times = process.env.SHOTS ? process.env.SHOTS.split(',').map(Number) : stills
  const contact = createCanvas(390 * 4, Math.ceil(times.length / 4) * 488)
  const pen = contact.getContext('2d')
  for (const [i, t] of times.entries()) {
    await compose(frame(t))
    pen.drawImage(canvas, (i % 4) * 390, Math.floor(i / 4) * 488, 390, 488)
    writeFileSync(S.previewDir + '/study/' + t + '.jpg', canvas.toBuffer('image/jpeg', 94))
  }
  writeFileSync(S.previewDir + '/study.jpg', contact.toBuffer('image/jpeg', 96))
} else {
  const proc = spawn(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'warning',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      S.width + 'x' + S.height,
      '-r',
      String(S.fps),
      '-i',
      'pipe:0',
      '-i',
      S.zh ? S.englishMovie : 'previews/final-mix.wav',
      '-map',
      '0:v',
      '-map',
      '1:a:0',
      '-c:v',
      'libx264',
      '-threads',
      '6',
      '-crf',
      '16',
      '-preset',
      'fast',
      '-profile:v',
      'high',
      '-level:v',
      '4.2',
      '-g',
      String(2 * S.fps),
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1',
      '-colorspace',
      'bt709',
      '-color_trc',
      'bt709',
      '-color_primaries',
      'bt709',
      '-c:a',
      ...(S.zh ? ['copy'] : ['aac', '-b:a', '256k', '-ar', '48000']),
      '-movflags',
      '+faststart',
      base + '.mp4',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  const finished = once(proc, 'close')
  const frames = frame(S.duration)
  for (let f = 0; f < frames; f++) {
    await compose(f)
    if (!proc.stdin.write(canvas.data())) await once(proc.stdin, 'drain')
    if (f % 120 === 0) console.log('Frame', f, '/', frames)
  }
  proc.stdin.end()
  if ((await finished)[0] !== 0) throw Error('FFmpeg failed')
}
