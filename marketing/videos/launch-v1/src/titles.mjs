import { c, smooth, ease, frac, rise, layer, pivot, grad, glow, glint, caption, brand } from './draw.mjs'
import { settings as S, times as T, words as W } from './config.mjs'
import { readFileSync } from 'node:fs'
const { billion, observed } = JSON.parse(readFileSync('recordings/demo.json'))
const ink = (y) => grad(70, y - 80, 1010, y + 60, '#78eaff', '#a4bfff', '#d3acff', '#f8bbff')

export function rain(img, t) {
  const z = 1.49 + 0.06 * Math.cos(t * 0.86) + 0.38 * (1 - rise(t, 0, 1.8))
  const x = 540 - (S.desktop.width * z) / 2 + Math.sin(t * 0.75) * 72
  c.drawImage(img, x, 675 - 500 * z, S.desktop.width * z, 1000 * z)
  // Reinforce the moving sides of the original canvas, preserving the quiet reading area.
  const side = 1.74 + 0.09 * Math.cos(0.8 * t)
  layer(0.53, () => {
    c.globalCompositeOperation = 'screen'
    const w = 308 * side
    for (const d of [-1, 1]) {
      c.save()
      if (d === 1) {
        c.translate(1080, 0)
        c.scale(-1, 1)
      }
      const pad = 18 + 18 * Math.sin(t * 0.7)
      const sx = d === 1 ? img.width - 616 : 0
      if (d === 1) {
        c.translate(w - pad, 0)
        c.scale(-1, 1)
      }
      c.drawImage(
        img,
        sx,
        0,
        616,
        img.height,
        d === 1 ? 0 : -pad,
        675 - 500 * side + 88 * Math.sin(t * 0.52),
        w,
        1000 * side,
      )
      c.restore()
    }
  })
  glow(84, 575, 760, 860, '#063eaa4b')
  glow(1022, 828, 770, 980, '#5226aa52')
  glow(545, 673, 664, 725, '#05071bd9')
  c.fillStyle = grad(0, 0, 0, 1350, '#07092070', '#060e200d', '#04081640')
  c.fillRect(0, 0, 1080, 1350)
}

function orbit(t, y, rx, ry, tilt, alpha) {
  layer(alpha, () => {
    c.translate(540, y)
    c.rotate(tilt)
    c.beginPath()
    c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    c.strokeStyle = grad(-rx, 0, rx, 0, '#9bedffbc', '#7e95ea33', '#cda6ff44', '#e9bbffc7')
    c.lineWidth = 1.75
    c.stroke()
    for (const offset of [0, Math.PI]) {
      const a = t + offset
      glint(
        Math.cos(a) * rx,
        Math.sin(a) * ry,
        12 + 8 * (0.5 + 0.5 * Math.cos(t * 5)),
        offset ? '#a7ebff' : '#ffddff',
      )
    }
  })
}

export function hook(t, cover = false) {
  const exit = ease(t, T.home - 0.31, T.home + 0.13)
  const twist = ease(t, T.twist - 0.28, T.twist + 0.27)
  const move = 1 + 0.04 * rise(t, 0.84, 2.48) - twist * 0.28 + 0.027 * smooth(t, 2.6, 5.42)
  const zoom = 0.91 + 0.09 * rise(t, 0, 0.88) + 0.034 * Math.exp(-((t - T.lock) ** 2) / 0.011)
  const elapsed = frac(t, -0.037, T.lock)
  const progress = 1 - (1 - elapsed) ** 1.74
  const tenthsOfYi = Math.round(observed / 1e7)
  const n = S.zh
    ? ((elapsed === 1 ? tenthsOfYi : Math.floor(tenthsOfYi * progress)) / 10).toFixed(1).padStart(4, '0')
    : (elapsed === 1 ? Number(billion) : Math.min(Number(billion) - 0.01, Number(billion) * progress)).toFixed(2)
  layer(1 - exit, () => {
    c.translate(0, -187 * twist - 160 * exit + (cover ? 28 : 0))
    pivot(540, 675, move * zoom * (1 + exit * 0.32))
    glow(385, 509, 550, 455, '#2f76ff4a')
    glow(756, 614, 560, 409, '#8543e449')
    const a = 0.16 * Math.sin(t * 0.93)
    orbit(-0.75 + t * 0.57, 515, 513, 187, -0.17 + a * 0.4, 0.88)
    orbit(2.54 + t * 0.48, 515, 510, 179, 0.14 - a * 0.5, 0.67)
    const chrome = grad(154, 370, 908, 620, '#9df9ff', '#ddf8ff', '#ffffff', '#c8bdff', '#f1baff')
    if (n.length !== 4) throw Error('Reframe the counter for this new total')
    const slots = S.zh ? [194, 418, 566, 716] : [231, 408, 584, 859]
    const size = S.zh ? 269 : 329
    for (let i = 0; i < 4; i++) {
      const digit = n[i]
      const y = digit === '.' ? (S.zh ? 586 : 605) : 502
      caption(digit, y, size, { x: slots[i], weight: 900, tracking: 0, w: S.zh ? 217 : 268, fill: chrome })
    }
    if (S.zh) {
      caption(W.unit, 527, 155, { x: 919, weight: 800, fill: chrome, show: rise(t, -0.2, 0.13) })
      caption(W.tokens, 865, 212, {
        w: 1000,
        font: 'Headline, TitleSC',
        weight: 800,
        tracking: -0.035,
        fill: ink(865),
        show: rise(t, -0.25, 0.19),
      })
    } else {
      caption(W.billion, 797, 162, { w: 853, weight: 800, tracking: -0.014, show: rise(t, -0.2, 0.13) })
      caption(W.tokens, 952, 157, {
        w: 867,
        weight: 800,
        tracking: 0.004,
        fill: ink(960),
        show: rise(t, -0.14, 0.22),
      })
    }
    const hit = Math.exp(-((t - T.lock) ** 2) / 0.013)
    layer(hit * 0.72, () => glow(553, 624, 553, 87, '#b0ebff90'))
  })
  if (cover) brand(164, 46)
  layer(1 - exit, () => {
    const drop = smooth(t, T.joke - 0.2, T.joke + 0.25)
    caption(W.computer, 916 - 37 * drop, 59, { weight: 500, show: rise(t, T.twist, T.twist + 0.39) })
    caption(W.deleted, 1012, 53, { weight: 400, show: rise(t, T.joke, T.joke + 0.33) })
    caption(W.history, 1090, 68, {
      fill: ink(1090),
      weight: 700,
      show: rise(t, T.joke + 0.14, T.joke + 0.54),
    })
  })
}
export function outro(t) {
  const a = rise(t, T.end - 0.066, T.end + 0.25)
  layer(a, () => {
    pivot(
      540,
      670,
      1.05 - 0.05 * rise(t, T.end - 0.22, T.domain + 0.45) + 0.018 * smooth(t, T.domain + 0.4, S.duration),
    )
    glow(530, 634, 802, 790, '#05091df0')
    layer(a, () => brand(303 + (1 - a) * 29, 42))
    caption(W.question, 551, 82, { weight: 600, show: rise(t, T.end - 0.04, T.end + 0.2) })
    caption(W.burn, 659, 85, { weight: 700, fill: ink(658), show: rise(t, T.end + 0.03, T.end + 0.31) })
    caption(W.get, 893, S.zh ? 64 : 47, { show: rise(t, T.end + 0.2, T.end + 0.47), weight: 700, fill: '#FFD27A' })
    const show = rise(t, T.domain - 0.19, T.domain + 0.12)
    caption(S.domain, 989, 66, { show, weight: 700, w: 943, tracking: -0.038 })
    layer(show, () => {
      const width = 462 * rise(t, T.domain, T.domain + 0.7)
      c.fillStyle = grad(540 - width, 0, 540 + width, 0, '#a4ebff00', '#9febff', '#e6c1ff', '#e6c1ff00')
      c.fillRect(540 - width, 1062, 2 * width, 2)
      glint(540 + Math.sin((t - T.domain) * 1.62) * width * 0.84, 1063, 11, '#bdefff')
    })
  })
}
