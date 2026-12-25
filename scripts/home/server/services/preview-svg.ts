import { Buffer } from 'node:buffer'
import { Resvg } from '@resvg/resvg-wasm'
import type { PreviewFields } from '../../../../app/utils/report/preview.ts'
import { certificateFonts, levelSeals } from './certificate-assets.ts'

const ink = '#321B16'
const wine = '#721A1A'
const gold = '#986622'
const serif = 'EB Garamond'
const italic = 'Cormorant Garamond'
const canvas = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">'

interface Art {
  paper: Uint8Array
  seal?: Uint8Array
  fontBuffers: Uint8Array[]
  brand: string
  domain: string
}

// The shared formatter already handles compact unit rollover. Strip only
// fractional padding, leaving integer zeroes (including 100M) intact.
export function certificateTokens(tokens?: string) {
  return tokens?.replace(/\.00(?=[KMBT]$)/, '').replace(/\.(\d)0(?=[KMBT]$)/, '.$1') ?? '—'
}

function text(value: string, size: number, weight = 400, color = ink, spacing = 0, family = serif, stroke = 0) {
  const safe = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const style = family === italic ? 'italic' : 'normal'
  return `<text font-family="${family}" font-style="${style}" font-size="${size}" font-weight="${weight}" fill="${color}" stroke="${color}" stroke-width="${stroke}" letter-spacing="${spacing}">${safe}</text>`
}

function raster(bytes: Uint8Array, x: number, y: number, width: number, height: number) {
  const data = Buffer.from(bytes).toString('base64')
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" xlink:href="data:image/png;base64,${data}"/>`
}

// Measure the shaped outlines using the same fonts as the final draw. This
// includes the italic overhang, kerning, letter spacing and fallback glyphs.
function measure(markup: string, fontBuffers: Uint8Array[]) {
  const svg = new Resvg(canvas + markup + '</svg>', { font: { fontBuffers, defaultFontFamily: serif } })
  try {
    const box = svg.getBBox()
    if (!box) throw new Error('Missing certificate glyphs')
    const { x, y, width, height } = box
    box.free()
    return { markup, x, y, width, height }
  }
  finally { svg.free() }
}

function place(run: ReturnType<typeof measure>, x: number, y: number, width: number, height: number, baseline = false) {
  const scale = Math.min(1, width / run.width, height / run.height)
  const dx = x - scale * (run.x + run.width / 2)
  const dy = baseline ? y : y - scale * (run.y + run.height / 2)
  return `<g transform="translate(${dx} ${dy}) scale(${scale})">${run.markup}</g>`
}

function identity(name: string | undefined, fonts: Uint8Array[]) {
  const handle = name ? '@' + name : 'Anonymous'
  const shape = (s: string) => measure(text(s, 51, 500, ink, 0, italic, .4), fonts)
  let run = shape(handle)
  const maxWidth = 552
  if (run.width * 28 / 51 > maxWidth) {
    const parts = Array.from(new Intl.Segmenter('en').segment(handle), p => p.segment)
    let lo = 1
    let hi = parts.length
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2)
      const candidate = shape(parts.slice(0, mid).join('') + '…')
      if (candidate.width * 28 / 51 <= maxWidth) lo = mid
      else hi = mid
    }
    run = shape(parts.slice(0, lo).join('') + '…')
  }
  return place(run, 382, 123, maxWidth, 44)
}

export function drawPreview(fields: PreviewFields, art: Art) {
  const { year, agent, name, tokens, days, streak, sessions, level, levelId } = fields
  const { paper, seal, fontBuffers } = art
  const config = levelId && levelSeals[levelId]
  // Only the user name can require the larger CJK fallback font.
  const latin = fontBuffers.slice(0, certificateFonts.length)
  const shape = (...args: Parameters<typeof text>) => measure(text(...args), latin)
  const metric = (value: string | undefined, label: string, x: number) =>
    place(shape(value ?? '—', 70, 600), x, 454, 179, 50, true)
    + place(shape(label, 29), x, 486, 176, 29, true)
  const title = shape(year + ' · ' + agent.toUpperCase() + ' WRAPPED', 26, 700, wine, 3.6)
  const half = Math.min(214, title.width / 2) + 18
  return `${canvas}
    ${raster(paper, 0, 0, 1200, 630)}
    ${config && seal ? raster(seal, 895 - config.size / 2, 248 - config.size / 2, config.size, config.size) : ''}
    <path d="M${386 - half} 70H122M${386 + half} 70H650M259 412V486M477 412V486M78 525H1122" fill="none" stroke="${gold}" stroke-width="1.8"/>
    ${place(title, 386, 69, 428, 22)}
    ${identity(name, fontBuffers)}
    ${place(shape(certificateTokens(tokens), 216, 600, '#791515', 1, 'Certificate Display'), 369, 250, 532, 159)}
    ${place(shape('OBSERVED TOKENS', 32, 700, ink, 7.8), 374, 365, 435, 23)}
    ${metric(days, 'Active days', 157)}
    ${metric(streak, 'Longest streak', 368)}
    ${metric(sessions, 'Sessions', 576)}
    ${level ? place(shape(level, 52, 600, wine, 0.4), 900, 466, 428, 40) : ''}
    <g transform="translate(86 569)">${text(art.brand, 38, 700, wine, 0, serif, .8)}</g>
    <g transform="translate(1113 569)" text-anchor="end">${text(art.domain, 31, 600, ink, 0, serif, .32)}</g>
  </svg>`
}

// PNG rendering intent 0, perceptual sRGB. Resvg emits untagged RGBA.
const srgb = Uint8Array.of(0, 0, 0, 1, 115, 82, 71, 66, 0, 174, 206, 28, 233)

export function renderCertificate(fields: PreviewFields, art: Art) {
  const svg = new Resvg(drawPreview(fields, art), { font: { fontBuffers: art.fontBuffers, defaultFontFamily: serif } })
  try {
    const image = svg.render()
    try {
      const png = image.asPng()
      const tagged = new Uint8Array(png.length + srgb.length)
      tagged.set(png.subarray(0, 33))
      tagged.set(srgb, 33)
      tagged.set(png.subarray(33), 33 + srgb.length)
      return tagged
    }
    finally { image.free() }
  }
  finally { svg.free() }
}
