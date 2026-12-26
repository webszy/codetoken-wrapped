import { GlobalFonts, createCanvas, loadImage, Path2D } from '@napi-rs/canvas'
import { globSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { settings as S, words as W } from './config.mjs'

const root = '../../../public/'
GlobalFonts.registerFromPath(root + 'aster/unbounded-latin.woff2', 'Headline')
GlobalFonts.registerFromPath(root + 'report/cormorant-italic.woff2', 'Italic')
GlobalFonts.registerFromPath(root + 'report/cormorant.woff2', 'Serif')
if (S.zh) {
  // Skia loads face 0 from a TTC by default. Select the simplified Chinese
  // face explicitly, keeping the glyph data in memory only.
  const ping = globSync([
    '/System/Library/Fonts/PingFang.ttc',
    '/System/Library/AssetsV2/com_apple_MobileAsset_Font*/*/AssetData/PingFang.ttc',
  ])[0]
  function loadFace(path, family, style, alias) {
    if (!path) throw Error('Missing system font: ' + family)
    const faces = execFileSync('fc-scan', ['--format=%{family[0]}|%{style[0]}|%{index}\\n', path], { encoding: 'utf8' })
    const index = faces.split('\n').find((line) => line.startsWith(family + '|' + style + '|'))?.split('|')[2]
    if (!index) throw Error('Missing font face: ' + family + ' ' + style)
    const glyphs = execFileSync('hb-subset', [path, '--face-index=' + index, '--text=' + Object.values(W).join(' '), '-o', '-'])
    if (!GlobalFonts.register(glyphs, alias)) throw Error('Cannot load font: ' + alias)
  }
  loadFace(ping, 'PingFang SC', 'Medium', 'SubSC')
  loadFace(ping, 'PingFang SC', 'Semibold', 'TitleSC')
  loadFace('/System/Library/Fonts/Supplemental/Songti.ttc', 'Songti SC', 'Bold', 'SerifSC')
}
const logo = await loadImage(
  Buffer.from(
    readFileSync(root + 'codetoken-logo.svg', 'utf8').replace(
      'width="80" height="80"',
      'width="240" height="240"',
    ),
  ),
)
export const canvas = createCanvas(S.width, S.height),
  c = canvas.getContext('2d')
export const plane = createCanvas(1080, 1350),
  p = plane.getContext('2d')
export const center = 540
export const sat = (x) => Math.max(0, Math.min(1, x))
export const lerp = (a, b, t) => a + (b - a) * t
export const frac = (t, a, b) => sat((t - a) / (b - a))
export const smooth = (t, a, b) => {
  const x = frac(t, a, b)
  return x * x * (3 - 2 * x)
}
export const ease = (t, a, b) => {
  const x = frac(t, a, b)
  return x < 0.5 ? 8 * x ** 4 : 1 - 8 * (1 - x) ** 4
}
export const rise = (t, a, b) => 1 - (1 - frac(t, a, b)) ** 4
export function setup() {
  c.resetTransform()
  c.fillStyle = '#060b1c'
  c.fillRect(0, 0, S.width, S.height)
  const s = Math.min(S.width / 1080, S.height / 1350)
  c.translate(S.width / 2, S.height / 2)
  c.scale(s, s)
  c.translate(-540, -675)
  c.imageSmoothingQuality = 'medium'
  p.imageSmoothingQuality = 'medium'
}
export function layer(alpha, fn) {
  if (alpha < 0.001) return
  c.save()
  c.globalAlpha *= sat(alpha)
  fn()
  c.restore()
}
export function pivot(x, y, s) {
  c.translate(x, y)
  c.scale(s, s)
  c.translate(-x, -y)
}
export function grad(x, y, u, v, ...colors) {
  const g = c.createLinearGradient(x, y, u, v)
  colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s))
  return g
}
export function glow(x, y, rx, ry, color) {
  c.save()
  c.translate(x, y)
  c.scale(rx, ry)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}
export function glint(x, y, r, col = '#f4ffff') {
  glow(x, y, r * 2.6, r * 2.6, col + '47')
  c.save()
  c.translate(x, y)
  c.scale(r * 0.81, r)
  c.fillStyle = col
  c.beginPath()
  c.moveTo(0, -1)
  c.quadraticCurveTo(0.07, -0.07, 1, 0)
  c.quadraticCurveTo(0.07, 0.07, 0, 1)
  c.quadraticCurveTo(-0.07, 0.07, -1, 0)
  c.quadraticCurveTo(-0.07, -0.07, 0, -1)
  c.fill()
  c.restore()
}
export function caption(text, y, size, options = {}) {
  let {
    x = 540,
    w = 940,
    font = 'Headline',
    weight = 600,
    tracking = -0.018,
    fill = '#f8faff',
    show = 1,
  } = options
  if (show <= 0.001) return
  const chinese = S.zh && /\p{Script=Han}/u.test(text)
  const literary = chinese && (font === 'Serif' || font === 'Italic')
  if (chinese) {
    font = literary ? 'SerifSC' : weight < 550 ? 'SubSC' : 'TitleSC'
    tracking = literary ? 0.035 : 0.01
  }
  c.save()
  c.globalAlpha *= sat(show * 1.6)
  const set = (size) => {
    c.font = Math.round(weight / 100) * 100 + ' ' + size.toFixed(2) + 'px ' + font
    c.letterSpacing = (size * tracking).toFixed(3) + 'px'
  }
  set(size)
  const ratio = Math.min(1, w / c.measureText(text).width)
  if (ratio < 1) {
    size *= ratio
    set(size)
  }
  const m = c.measureText(text)
  c.textAlign = 'left'
  let right = m.actualBoundingBoxRight
  let bounds = m
  // Skia can return the first run's ink bounds for a mixed Latin/Han line.
  // Use the full advance with just the final punctuation's empty space removed.
  if (S.zh && /[。，？]$/u.test(text)) {
    const last = c.measureText(text.at(-1))
    right = m.width - last.width + last.actualBoundingBoxRight
    if (chinese) bounds = c.measureText('编')
  }
  const xx = x - (right - m.actualBoundingBoxLeft) / 2
  const yy = y + (bounds.actualBoundingBoxAscent - bounds.actualBoundingBoxDescent) / 2
  if (show < 1) {
    c.beginPath()
    c.rect(-100, y - size, 1280, 1.6 * size)
    c.clip()
    c.translate(0, size * (1 - show) * 0.99)
  }
  c.fillStyle = fill
  if (chinese && !literary && weight >= 600) {
    c.lineWidth = size * (weight >= 700 ? 0.022 : 0.011)
    c.lineJoin = 'round'
    c.strokeStyle = fill
    c.strokeText(text, xx, yy)
  }
  c.fillText(text, xx, yy)
  c.restore()
}
export function brand(y, size) {
  const logoSize = size * 1.36
  c.save()
  c.font = '500 ' + size + 'px Headline'
  c.letterSpacing = -size * 0.044 + 'px'
  const x = (1080 - c.measureText(W.brand).width - logoSize - size * 0.31) / 2
  c.drawImage(logo, x, y - logoSize * 0.5, logoSize, logoSize)
  caption(W.brand, y, size, { x: 540 + (logoSize + size * 0.31) / 2, weight: 500, tracking: -0.044 })
  c.restore()
}
export function dim(top, bottom, color = '#050c1c') {
  c.fillStyle = grad(0, top, 0, bottom, color + '00', color + 'f6')
  c.fillRect(0, Math.min(top, bottom), 1080, Math.abs(top - bottom))
  c.fillStyle = color + 'f6'
  if (top > bottom) c.fillRect(0, 0, 1080, bottom)
  else c.fillRect(0, bottom, 1080, 1350 - bottom)
}
export function feather(y, edge, vertical = true) {
  const t = vertical ? p.createLinearGradient(0, y, 0, edge) : p.createLinearGradient(y, 0, edge, 0)
  t.addColorStop(0, '#000')
  t.addColorStop(1, '#0000')
  p.save()
  p.globalCompositeOperation = 'destination-in'
  p.fillStyle = t
  p.fillRect(0, 0, 1080, 1350)
  p.restore()
}
const pointer = new Path2D(
  'M1 0 Q-2 -2 -2 3 L-2 49 Q-2 54 2 51 L13 41 L23 62 Q24 64 26 63 L34 59 Q36 58 35 56 L25 36 L41 35 Q46 35 42 31 Z',
)
export function cursor(x, y, t, clicks) {
  const delta = t - clicks.filter((q) => t >= q).at(-1)
  if (delta >= 0 && delta < 0.34) {
    const k = rise(delta, 0, 0.43)
    layer((1 - delta / 0.34) * 0.8, () => {
      c.strokeStyle = '#9ceeff'
      c.lineWidth = 4 * (1 - 0.8 * k)
      c.beginPath()
      c.arc(x, y, 9 + 50 * k, 0, 7)
      c.stroke()
    })
  }
  c.save()
  c.translate(x, y)
  c.rotate(-0.29)
  const s = 0.94 * (1 - 0.18 * (smooth(delta || 0, -0.03, 0.045) - smooth(delta || 0, 0.045, 0.17)))
  c.scale(s, s)
  c.lineJoin = 'round'
  c.strokeStyle = '#050915'
  c.lineWidth = 5
  c.fillStyle = '#fff'
  c.shadowColor = '#030617a0'
  c.shadowBlur = 13
  c.shadowOffsetY = 5
  c.stroke(pointer)
  c.shadowColor = 'transparent'
  c.fill(pointer)
  c.restore()
}
