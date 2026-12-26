import { c, lerp, smooth, ease, rise, layer, grad, glow, glint, caption, dim } from './draw.mjs'
import { words as W, times as T } from './config.mjs'
import { loadImage } from '@napi-rs/canvas'
import { createStarPoints, drawStars } from '../../../../app/utils/report/stars.ts'
const [annual, habits, keepsake] = await Promise.all(
  ['annual.png', 'habits.png', 'keepsake.png'].map((path) => loadImage('recordings/' + path)),
)
const hills = await loadImage('../../../app/assets/letter/observatory.webp')
const stars = createStarPoints(270)
// Use the native 800 x 1000 report coordinates so the original foil type and portrait stay intact.
function paper(img, x, y, z) {
  c.drawImage(img, 540 - x * z, 675 - y * z, 800 * z, 1000 * z)
}
// One continuous top-to-bottom reveal. Clip at the leading edge to prevent
// unrelated body text from double-exposing during the page change.
function reveal(progress, draw) {
  if (progress <= 0) return
  if (progress >= 1) return layer(1, draw)
  layer(1, () => {
    const y = progress * 1580 - 110
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(1080, 0)
    c.lineTo(1080, y - 90)
    c.lineTo(0, y + 90)
    c.closePath()
    c.clip()
    draw()
    c.fillStyle = grad(540, y - 182, 570, y, '#fff0ab00', '#fbd09638')
    c.fillRect(0, 0, 1080, 1350)
  })
}
function field(t) {
  c.fillStyle = '#060e1f'
  c.fillRect(0, 0, 1080, 1350)
  glow(530, 665, 865, 941, '#1c385cda')
  drawStars(c, stars, 1080, 1350, t)
}
export function report(open, t) {
  const turn = smooth(t, T.habits - 0.24, T.habits + 0.05)
  const roast = smooth(t, T.roast - 0.2, T.roast + 0.1)
  const wide = ease(t, T.full - 0.23, T.full + 0.42)
  const last = ease(t, T.end - 0.17, T.end + 0.29)
  const step = ease(t, T.report - 0.26, T.numbers + 0.04)
  const stats = ease(t, T.numbers - 0.12, T.numbers + 0.64)
  const focus = smooth(t, T.report - 0.1, T.report + 0.2)
  let z = lerp(1.13, 1.78, step) - 0.15 * stats
  let y = 500 - 139 * step + 111 * stats
  z += 0.04 * rise(t, T.numbers + 0.42, T.habits)
  const x = 400
  const cScale = 1.37 + 0.12 * smooth(t, T.demo - 0.16, 14.29) - 0.137 * smooth(t, 14.29, 15.07)
  if (open && focus < 1) {
    const r = lerp(cScale, z / 0.82, smooth(t, 15.18, 15.48))
    const cy = 500 + (y - 500) * 0.82
    c.drawImage(open, 540 - 450 * r, 675 - cy * r, 900 * r, 1000 * r)
    const a = rise(t, 14.01, 14.26) * (1 - smooth(t, 14.75, 14.94))
    layer(a, () => {
      const pos = 189 - 28 * rise(t, 14.1, 15.28)
      glow(540, pos, 560, 245, '#081326f7')
      caption(W.annual, pos - 32, 57, {
        fill: '#f3cd90',
        font: 'Serif',
        tracking: 0.015,
        show: rise(t, 14.06, 14.45),
      })
      caption(W.wrapped, pos + 61, 87, {
        fill: '#fff1d8',
        font: 'Italic',
        tracking: 0.002,
        show: rise(t, 14.11, 14.43),
      })
    })
  }
  if (focus > 0 && turn < 1) {
    layer(focus, () => {
      if (focus === 1 && (z < 1.36 || y * z < 675)) field(t)
      paper(annual, x, y, z)
      // Reduce peripheral detail while the camera is tracking the main figures.
      layer(step, () => {
        dim(915 + 61 * stats, 1260 - 86 * stats)
        layer(stats, () => dim(123, 0))
      })
    })
  }
  if (turn > 0 && roast < 1) {
    reveal(turn, () => {
      const travel =
        0.17 * smooth(t, T.habits - 0.19, T.roast) + 0.83 * smooth(t, T.habits + 0.57, T.roast - 0.3)
      const s = 1.47 + 0.025 * travel + 0.025 * Math.sin(Math.PI * travel)
      paper(habits, 400, 460 + 86 * travel, s)
      if (t < T.habits + 0.5) layer(1 - rise(t, T.habits - 0.05, T.habits + 0.5), () => dim(440, 1080))
      dim(1060 + 153 * travel, 1360)
      layer(travel, () => dim(282, 0))
    })
  }
  if (roast > 0) {
    reveal(roast, () => {
      const close = 2.31 + 0.113 * smooth(t, T.roast, T.full)
      const z = lerp(close, 1.19, wide) - last * 0.47
      const y = lerp(656, 500, wide) - 45 * last
      if (z < 1.35) field(t)
      paper(annual, 400, y, z)
      layer(wide, () => {
        c.drawImage(keepsake, 0, 0, 1600, 2000, 540 - 400 * z, 675 - y * z, 800 * z, 1000 * z)
      })
      layer(1 - smooth(t, T.full - 0.08, T.full + 0.16), () => {
        const cut = 675 + (602 - y) * z,
          foot = 675 + (747 - y) * z
        c.save()
        c.beginPath()
        c.rect(0, 0, 1080, cut)
        c.rect(0, foot, 1080, 1350 - foot)
        c.clip()
        c.drawImage(hills, -10, 0, 1100, 1375)
        layer(0.66, () => drawStars(c, stars, 1080, 1350, t))
        c.restore()
        c.fillStyle = grad(0, cut - 2, 0, cut + 53, '#081327', '#09142900')
        c.fillRect(0, cut - 2, 1080, 55)
        c.fillStyle = grad(0, foot - 23, 0, foot + 1, '#08132700', '#081327')
        c.fillRect(0, foot - 23, 1080, 25)
        glow(536, 717, 565, 348, '#b3843e12')
        layer(1 - smooth(t, T.full - 0.26, T.full - 0.065), () =>
          caption(W.level, 314, 104, {
            font: 'Italic',
            weight: 400,
            tracking: -0.015,
            show: rise(t, T.roast + 0.03, T.roast + 0.38),
            fill: grad(110, 180, 899, 360, '#e4af67', '#fff4cb', '#ffd698'),
          }),
        )
        const q = rise(t, T.roast + 0.12, T.roast + 0.48)
        layer(q * (1 - smooth(t, T.full - 0.26, T.full - 0.065)), () =>
          glint(540, 467, 15 + Math.cos(t * 5) * 3, '#ffe4a8'),
        )
      })
    })
  }
}
