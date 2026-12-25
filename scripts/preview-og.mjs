import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { initWasm } from '@resvg/resvg-wasm'
import sharp from 'sharp'
import { officialDemo } from '../app/utils/report/official-demo.ts'
import { previewFields } from '../app/utils/report/preview.ts'
import { officialShareId, shareLink } from '../shared/wrapped/sharing.ts'
import { certificateFonts, cjkFont, levelSeals, needsCjk, stationery } from './home/server/services/certificate-assets.ts'
import { certificateTokens, renderCertificate } from './home/server/services/preview-svg.ts'

const out = process.argv[2] || 'docs/previews/certificate'
mkdirSync(out, { recursive: true })
await initWasm(readFileSync(new URL(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm'))))
const fonts = certificateFonts.map(name => readFileSync('scripts/home/server/assets/og/' + name))
const paper = readFileSync('public/' + stationery)
const domain = new URL(shareLink(officialShareId).shareUrl).hostname
const { report, nickname } = officialDemo

// Synthetic inputs stay here. Use the production projection and raw level resolver.
const samples = [
  ['level-01', '@W', 12500],
  ['level-02', '@独立开发者', 100000000, { companions: ['claude'] }],
  ['level-03', nickname, 3990000000],
  ['level-04', '@AnExtremelyLongDeveloperUsername', 12680000000, { companions: ['antigravity'], sessions: 1357953 }],
  ['level-05', 'Étoile_Данные', 42500000000, { companions: ['grok'], activeDays: 305, longestStreak: 104 }],
  ['level-06', 'Orion', 999990000000],
  ['trillions', 'Arc', 12680000000000],
  ['zero', undefined, 0, { activeDays: 0, longestStreak: 0, sessions: 0 }],
]

for (const [id, name, totalTokens, overrides] of samples) {
  const fields = previewFields({ ...report, totalTokens, ...overrides }, name)
  const seal = readFileSync('public/' + levelSeals[fields.levelId].asset)
  const fontBuffers = needsCjk(name) ? [...fonts, readFileSync('public/' + cjkFont)] : fonts
  const start = performance.now()
  const png = renderCertificate(fields, { seal, paper, fontBuffers, domain, brand: 'CodeToken Wrapped' })
  const path = join(out, id + '.png')
  console.log(path, fields.level, certificateTokens(fields.tokens), png.length, Math.round(performance.now() - start) + 'ms')
  writeFileSync(path, png)
  if (id === 'level-03') {
    for (const width of [600, 360]) {
      await sharp(png).resize(width).png().toFile(join(out, 'sample-' + width + '.png'))
    }
  }
}

const levels = samples.filter(([id]) => id.startsWith('level-'))
const tiles = await Promise.all(levels.map(async ([id], i) => ({
  input: await sharp(join(out, id + '.png')).resize(600).toBuffer(),
  left: i % 2 * 612,
  top: Math.floor(i / 2) * 327,
})))
await sharp({ create: { width: 1212, height: Math.ceil(tiles.length / 2) * 327 - 12, channels: 3, background: '#fff' } })
  .composite(tiles).png().toFile(join(out, 'levels.png'))
