import { readFileSync } from 'node:fs'
import {
  c,
  p,
  plane,
  smooth,
  rise,
  ease,
  lerp,
  layer,
  grad,
  glow,
  caption,
  cursor,
  feather,
  brand,
} from './draw.mjs'
import { words as W, times as T } from './config.mjs'

const data = JSON.parse(readFileSync('recordings/home.json'))
const blue = (y) => grad(182, y - 32, 890, y + 60, '#85e6ff', '#abbcff', '#e3b2ff')
export function home(img, t, f) {
  const {
    clip: [u, v, w, h],
    cursor: [mx, my],
  } = data[f]
  const enter = rise(t, T.home - 0.14, T.home + 0.53)
  const into = smooth(t, T.agents - 0.39, T.agents + 0.16)
  const back = ease(t, T.prompt - 0.18, T.prompt + 0.15)
  const magnify = ease(t, T.prompt + 0.05, T.prompt + 0.66)
  const consent = smooth(t, T.copy, T.copy + 0.19) - smooth(t, T.agree + 0.03, T.agree + 0.25)
  const view = ease(t, T.agree + 0.55, T.demo - 0.29)
  // Track one unmodified web capture. The crop's soft edge excludes unrelated controls.
  const follow = (mx - 620) * 0.063 * into * (1 - back)
  let x = 620 + follow + 14 * magnify
  let y = lerp(438, 466.5, into)
  let z = lerp(0.94, 0.839, enter) + 0.016 * smooth(t, 6.13, 7.44)
  z = lerp(z, 2.66, into)
  let top = lerp(148, 408, smooth(t, 7.29, 7.56)),
    bottom = lerp(854, 503, smooth(into, 0.18, 0.7))
  let dest = lerp(725, 670, into)
  if (t >= T.prompt - 0.18) {
    y = lerp(y, 550, back)
    y = lerp(y, 608, magnify)
    dest = lerp(dest, 715, back)
    top = lerp(top, 410, back)
    bottom = lerp(bottom, 693, back)
    top = lerp(top, 572, magnify)
    bottom = lerp(bottom, 650, magnify)
    z = lerp(z, 1.42, back)
    z = lerp(z, 3.65, magnify)
    x = lerp(x, 620, consent)
    y = lerp(y, 500, consent)
    top = lerp(top, 307, consent)
    bottom = lerp(bottom, 726, consent)
    z = lerp(z, 2, consent)
    y = lerp(y, 712, view)
    x = lerp(x, 620, view)
    z = lerp(z, 2.25, view)
    top = lerp(top, 685, view)
    bottom = lerp(bottom, 838, view)
  }
  const tx = (n) => 540 + (n - x) * z,
    ty = (n) => dest + (n - y) * z
  // Keep the selector and the opening of the prompt legible at different focal lengths.
  function project(left, upper, lower, base, scale, featherT, featherB, edge = 0) {
    p.clearRect(0, 0, 1080, 1350)
    p.drawImage(img, 540 + (u - left) * scale, base + (v - upper) * scale, w * scale, h * scale)
    feather(base + featherT, base)
    const end = base + (lower - upper) * scale
    feather(end - featherB, end)
    if (edge) {
      feather(edge, 0, false)
      feather(1080 - edge, 1080, false)
    }
    if (edge > 200) {
      const strength = (edge - 200) / 31
      feather(130 * strength, 58 * strength, false)
      feather(1080 - 130 * strength, 1080 - 58 * strength, false)
    }
    c.drawImage(plane, 0, 0)
  }
  const opacity = enter * (1 - smooth(t, T.demo - 0.12, T.demo + 0.03))
  layer(opacity, () => {
    const ft = lerp(88, Math.max(10, (444 - top) * z * 0.92), into)
    const fb = lerp(76, Math.max(10, (bottom - 490) * z * 0.93), into)
    const focus = magnify * (1 - consent) * (1 - view)
    const flareTop = lerp(lerp(ft, 35, back), 61, focus)
    const flareBottom = lerp(lerp(fb, 31, back), 48, focus)
    project(x, top, bottom, ty(top), z, flareTop, flareBottom, 39 + 192 * focus)
    if (into > 0 && back < 1) {
      const a = smooth(into, 0.65, 1) * (1 - smooth(t, T.prompt - 0.29, T.prompt - 0.07))
      layer(a, () => {
        const reading = smooth(t, T.agents + 0.07, T.agents + 0.64)
        const zoom = lerp(1.37, 2.34, reading)
        const left = lerp(620, 476, reading) + 7 * Math.sin(t * 2.3)
        project(left, 493, 584, 826 + 12 * (1 - a), zoom, 20, 25, 52 + 45 * reading)
      })
    }
    layer((1 - smooth(t, 7.24, 7.52)) * rise(t, T.home - 0.08, T.home + 0.36), () => {
      glow(540, 271, 570, 237, '#060b1beb')
      caption(W.introducing, 207, 47, {
        weight: 400,
        fill: '#aecafb',
        show: rise(t, T.home - 0.05, T.home + 0.34),
      })
      layer(rise(t, T.home + 0.06, T.home + 0.44), () =>
        brand(312 + 44 * (1 - rise(t, T.home + 0.06, T.home + 0.48)), 65),
      )
    })
    layer(
      smooth(t, T.agents - 0.21, T.agents + 0.03) * (1 - smooth(t, T.prompt - 0.28, T.prompt - 0.06)),
      () => {
        glow(540, 370, 541, 312, '#060b1bde')
        caption(W.agents, 310, 94, { show: rise(t, T.agents - 0.35, T.agents + 0.12) })
        caption(W.year, 427, 98, { fill: blue(430), show: rise(t, T.agents - 0.22, T.agents + 0.28) })
      },
    )
    layer(smooth(t, T.prompt - 0.06, T.prompt + 0.11) * (1 - view), () => {
      const by = 320 - consent * 133
      glow(540, by, 570, 190, '#070d20de')
      caption(W.prompt, by, 80, { fill: blue(by), show: rise(t, T.prompt - 0.06, T.prompt + 0.23) })
    })
    const show = smooth(t, T.agents - 0.07, T.agents + 0.26) * (1 - smooth(t, T.demo - 0.05, T.demo + 0.08))
    layer(show, () => cursor(tx(mx), ty(my), t, [...T.switch, T.copy, T.agree, T.demo - 0.07]))
  })
}
