// Extracted from CodeToken-Letter-Editor.html, supplied for the 2026 letter.
// The editor still drives the pen, stamp, Codex signature, mask and timing.
// The other authors supply their own marks and strokes to the same mechanism.
import { companionSignatures } from './signatures.js'

export function createRenderer(canvas, margin) {
  const main = canvas.getContext('2d'),
    pi = Math.PI,
    T = 2 * pi,
    {
      sin,
      cos,
      min,
      max,
      sqrt
    } = Math
  let g = main, seed
  const rnd = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296,
    cl = x => min(1, max(0, x)),
    ease = x => cl(x) ** 2 * (3 - 2 * cl(x)),
    mix = (a, b, k) => a + (b - a) * k

  function surface(w, h, scale = 1) {
    const c = document.createElement('canvas')
    c.width = w * scale
    c.height = h * scale
    let ctx = c.getContext('2d')
    ctx.scale(scale, scale)
    ctx.lineCap = ctx.lineJoin = 'round'
    return ctx
  }

  function fill(c) {
    g.fillStyle = c
    g.fill()
  }

  function stroke(c, w = 1) {
    g.strokeStyle = c
    g.lineWidth = w
    g.stroke()
  }

  function path(s, c, b, w) {
    let p = new Path2D(s)
    if (c) {
      g.fillStyle = c
      g.fill(p)
    }
    if (b) {
      g.strokeStyle = b
      g.lineWidth = w
      g.stroke(p)
    }
  }

  function line(x, y, u, v, c, w = 1) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(u, v)
    stroke(c, w)
  }

  function dot(x, y, r, c, b, w = 1) {
    g.beginPath()
    g.arc(x, y, r, 0, T)
    if (c) fill(c)
    if (b) stroke(b, w)
  }

  function rect(x, y, w, h, c) {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }

  function grad(x, y, u, v, ...colors) {
    let a = g.createLinearGradient(x, y, u, v)
    colors.forEach((c, i) => a.addColorStop(i / (colors.length - 1), c))
    return a
  }

  function glow(x, y, r, c) {
    let a = g.createRadialGradient(x, y, 0, x, y, r)
    a.addColorStop(0, c)
    a.addColorStop(1, c.slice(0, 7) + '00')
    rect(x - r, y - r, 2 * r, 2 * r, a)
  }

  function star(x, y, r, c) {
    g.save()
    g.translate(x, y)
    g.scale(r, r)
    path('M0 -1.25Q.07 -.1 1 0Q.07 .09 0 1.25Q-.07 .09 -1 0Q-.07 -.1 0 -1.25Z', c)
    g.restore()
  }

  function label(s, x, y, font, c, space = 0) {
    g.save()
    g.font = font
    g.textAlign = 'center'
    g.fillStyle = c
    if ('letterSpacing' in g) g.letterSpacing = space + 'px'
    g.fillText(s, x + space / 2, y)
    g.restore()
  }

  function logo(x, y, r, c) {
    if (author) {
      const { mark } = author
      const ratio = r * 2 / max(mark.naturalWidth, mark.naturalHeight)
      const w = mark.naturalWidth * ratio
      const h = mark.naturalHeight * ratio
      g.drawImage(mark, x - w / 2, y - h / 2, w, h)
      return
    }
    g.save()
    g.translate(x, y)
    g.scale(r / 40, r / 40)
    for (let i = 0; i < 6; i++) {
      path('M-13.86 8V-19L6 -30.47A21 21 0 0 1 35.88 -4.24', null, c, 4.4)
      g.rotate(pi / 3)
    }
    g.restore()
  }
  let pen, stamp, seal, author

  function gold(a, b) {
    return grad(0, a, 0, b, '#643811', '#d99d46', '#fff6cc', '#e5ae54', '#7c4515', '#ffd989', '#a06b25', '#47220b')
  }

  function metal(a, b) {
    return grad(a, 0, b, 0, '#633509', '#ecc26b', '#ffeb9c', '#b26b26', '#643510', '#ffe7a4', '#c38731', '#4a2607')
  }

  function lacquer(r) {
    return grad(0, -r, 0, r, '#050d21', '#142850', '#5679a6', '#182f58', '#0d2040', '#040b1f', '#020714', '#12254a', '#010307')
  }

  function makePen(writer) {
    const next = writer?.name === 'Codex' ? undefined : writer
    if (next && !Object.hasOwn(companionSignatures, next.name)) throw new RangeError('Unsupported letter author')
    if (pen && next?.mark === author?.mark && next?.name === author?.name && next?.color === author?.color) return
    author = next
    // In the editor this is the state of the PRNG just after stationery() finishes.
    seed = 2988989720
    pen = surface(528, 92, 3)
    stamp = surface(250, 380, 2)
    seal = surface(150, 150, 3)
    g = pen
    g.translate(6, 46)
    path('M4 0L57 -12L106 -13L106 13L57 12Z', '#040913')
    path('M0 0Q31 -7 54 -20L86 -13V13L54 20Q28 6 0 0Z', gold(-20, 20), '#ffe591', .78)
    path('M4 0Q30 -5 54 -16L80 -10M4 0Q30 5 54 16L80 10M48 -8L58 -13L71 -8L58 -6L52 0L58 6L71 8L58 13L48 8', null, '#6f400f', 1.13)
    line(1, 0, 40, 0, '#3f2208', 1.2)
    dot(40, 0, 2.8, '#271209', '#faf0b3', .8)
    star(61, 0, 5, '#553309')
    dot(1, 0, 2, '#fff1b7')
    path('M79 -19C102 -14 129 -18 157 -23L163 23Q114 14 79 19Z', lacquer(22))
    for (let [x, w, r] of [[78, 5, 21], [86, 2, 19], [145, 4, 23], [151, 3, 24], [156, 11, 25], [169, 3, 25]]) {
      rect(x, -r, w, 2 * r, gold(-r, r))
      line(x, -r, x, r, '#4e2b15', .8)
    }
    path('M172 -25Q252 -29 398 -25L437 -23Q474 -20 475 0T437 23Q275 30 172 25Z', lacquer(27), '#977340', .9)
    line(180, -19, 430, -17, '#eff8ffa8', 1.35)
    line(179, 22, 430, 20, '#5796d984', .8)
    for (let i = 0; i < 17; i++) {
      let x = 326 + rnd() * 115
      star(x, (rnd() - .5) * 26, 1 + rnd() * 2.2, '#f2cc84ba')
    }
    logo(203, 0, 17.8, '#ffdf9b')
    if (author) {
      const { name } = author
      const size = name.length > 7 ? 16 : name.length > 5 ? 23 : 26
      label(name, 271, size * .33, size + 'px Georgia,serif', '#ffe1a1', name.length > 7 ? .15 : 1.6)
    }
    else label('Codex', 271, 9, '26px Georgia,serif', '#ffe1a1', 2.3)
    for (let [x, w, r] of [[323, 2, 26], [329, 12, 27], [345, 3, 26], [439, 5, 23], [446, 11, 22], [459, 2, 19]]) rect(x, -r, w, r * 2, gold(-r, r))
    path('M451 -18Q409 -35 356 -33L316 -31Q303 -29 311 -24L326 -21Q388 -31 447 -10Z', gold(-33, -10), '#d49942', .7)
    path('M449 -17Q398 -35 320 -29', null, '#fff9c4', 1.1)
    g = stamp
    g.translate(125, 300)
    function ell(y, rx, ry, c, b, w) {
      g.beginPath()
      g.ellipse(0, y, rx, ry, 0, 0, T)
      fill(c)
      if (b) stroke(b, w)
    }
    let brass = metal(-77, 77)
    path('M-77 0V-35H77V0C77 40 -77 40 -77 0', brass)
    for (let y of [0, -6, -29]) path('M-77 ' + y + 'c0 40 154 40 154 0', null, '#69340d', 2.5)
    ell(-36, 77, 31, grad(0, -70, 0, -5, '#9a5b23', '#ffe397', '#b57d34'), '#ffe59d', 2)
    path('M-61 -37Q-29 -62 -28 -88H28Q29 -62 61 -37C64 -7 -64 -7 -61 -37', metal(-61, 61), '#9b5d21', 1.3)
    for (let y of [-76, -82, -88]) ell(y, 37, 12, metal(-37, 37), '#6b3e17', 2)
    path('M-30 -90C-17 -139 -70 -169 -58 -224C-44 -273 44 -273 58 -224C70 -169 17 -139 30 -90Q0 -70 -30 -90', grad(-59, 0, 59, 0, '#110d15', '#414963', '#17243e', '#0f172a', '#070c1c', '#040714', '#203652'), '#ba863e', 1.2)
    path('M-39 -213Q0 -182 39 -213M-26 -101Q0 -85 26 -101', null, '#e6c17c', 2)
    ell(-222, 55, 31, '#111e38', '#f6d790', 4)
    ell(-222, 48, 25, '#132139', '#c98339', 1.1)
    g.save()
    g.translate(0, -222)
    g.scale(1, .63)
    logo(0, 0, 34, '#ffdf91')
    g.restore()
    g = seal
    g.translate(75, 75)
    g.rotate(-.17)
    if (author) {
      dot(0, 0, 61, author.color, '#ffda94', 1.7)
      dot(0, 0, 56, grad(-52, -52, 52, 52, '#16082020', '#0c082273', '#090817ad'), '#ffdb9d', 1.3)
      dot(0, 0, 50, null, '#1007178a', 1.8)
      g.save()
      g.shadowColor = '#160c1399'
      g.shadowOffsetY = 5
      // The diagonal marks reach the corners of their square view boxes.
      logo(0, 0, author.name === 'Claude' ? 40 : 33)
      g.restore()
    }
    else {
      dot(0, 0, 61, '#ac291c', '#f08b53', 1.7)
      dot(0, 0, 56, '#c13721', '#ffbb70', 1.3)
      dot(0, 0, 50, null, '#601c15', 1.8)
      logo(0, 2, 46, '#7b150f')
      logo(0, 0, 46, '#ffdd9b')
    }
    for (let j = 0; j < 32; j++) {
      let a = j * T / 32
      dot(53 * cos(a), 53 * sin(a), .95, '#ffd190')
    }
    g.globalCompositeOperation = 'destination-out'
    for (let j = 0; j < 3000; j++) {
      let a = rnd() * T,
        d = sqrt(rnd()) * 63
      dot(d * cos(a), d * sin(a), rnd() ** 4 * 1.55, '#0005')
    }
  }
  let clock = 0,
    hit = 0,
    written = 0,
    total = 0
  const tracks = [],
    rows = []
  const dry = surface(800, 1000, 2)
  let drawn = 0
  let staticBody = []

  function resetDry() {
    drawn = 0
    g = dry
    g.clearRect(0, 0, 800, 1000)
    for (const q of staticBody) trace(q, q.b)
  }

  function setup(lines, n, font, mode, writer) {
    makePen(writer)
    tracks.length = 0
    rows.length = 0
    const pitch = min(95, 378 / lines.length),
      first = 446 - pitch * (lines.length - 1) * .5
    seed = 131
    clock = 1.02
    lines.forEach((items, j) => {
      const cy = first + j * pitch
      rows.push(cy + min(.65 * n, pitch * .46))
      if (!items.length) return
      // Leave space for full-height CJK glyphs, accents and descenders in fallback
      // fonts without changing the editor's baseline or pen path.
      const pad = Math.ceil(n * .3)
      const layer = surface(650, Math.ceil(pitch) + 2 * pad, 2),
        sy = pitch / 2
      layer.translate(0, pad)
      layer.font = font
      layer.fillStyle = '#ffedc9'
      layer.textBaseline = 'alphabetic'
      let x = 20,
        parts = [],
        begin = clock
      for (const {
        s,
        w,
        punct
      } of items) {
        const met = layer.measureText(s),
          space = !s.trim()
        const western = /^[a-zA-Z0-9À-ž,.!?‘“’”]/u.test(s)
        let y = sy + n * (western ? .245 : .342) + n * (rnd() - .5) * .041
        layer.save()
        layer.translate(x + w / 2, y)
        layer.rotate((rnd() - .52) * .063)
        layer.transform(1, 0, -.084, 1, 0, 0)
        layer.fillText(s, -w / 2, 0)
        layer.restore()
        let mid = (met.actualBoundingBoxAscent || 0) - (met.actualBoundingBoxDescent || 0)
        let yc = cy + y - sy - mid * .51
        let duration = (space ? .075 : punct ? .138 : western ? .067 + .09 * w / n : .263) * (.89 + rnd() * .22)
        let pause = punct ? .145 : 0
        parts.push({
          a: clock,
          b: clock + duration,
          x: 80 + x,
          w,
          y: space ? cy : yc,
          amp: space ? 0 : punct ? .045 : western ? .134 : .209,
          space
        })
        clock += duration + pause
        x += w
      }
      let start = parts[0],
        end = parts[parts.length - 1]
      tracks.push({
        a: begin,
        b: clock,
        p: [[start.x, start.y], [end.x + end.w, end.y]],
        parts,
        layer,
        pad,
        cy,
        pitch,
        n
      })
      clock += .42
    })

    // Continuations are fully inked before the first frame, including when seeking.
    const continuation = mode === 'continued' || mode === 'last'
    staticBody = continuation ? tracks.splice(0) : []
    resetDry()
    if (mode === 'last' || mode === 'only') {
      clock = continuation ? 1.02 : clock + .18
      autograph()
      written = clock
      hit = clock + 1.42
      total = hit + 1.64
    } else {
      hit = Infinity
      written = tracks.at(-1)?.b ?? 0
      total = tracks.length ? written + 1.12 : 0
    }
    return total
  }

  // The mask follows the pen across a line. Only the signature uses fixed paths.

  function reveal(q, time) {
    const {
      parts,
      layer,
      pad,
      cy,
      pitch,
      n
    } = q
    let idx = 0
    while (idx + 1 < parts.length && time >= parts[idx + 1].a) idx++
    const z = parts[idx],
      u = cl((time - z.a) / (z.b - z.a)),
      next = parts[idx + 1],
      prev = parts[idx - 1]
    const x = z.x + z.w * (.75 * u + .25 * ease(u))
    let y = z.y + n * z.amp * (.8 * sin(T * u * 1.58 - .72) + .29 * sin(T * u * 3.05)) * sin(pi * u)
    if (u < .30 && prev) y += .5 * (prev.y - z.y) * (1 - ease(u / .30))
    if (u > .7 && next) y += .5 * (next.y - z.y) * ease((u - .70) / .3)
    if (z.space) y -= n * .19 * sin(pi * u)
    const bottom = cy + pitch / 2,
      top = cy - pitch / 2,
      cut = time >= q.b ? 739 : x + (idx === parts.length - 1 ? 12 * ease((u - .64) / .36) : 0)
    g.save()
    g.beginPath()
    g.moveTo(76, top - 1 - pad)
    g.lineTo(cut + .12 * (y - top + pad), top - 1 - pad)
    g.lineTo(cut, y)
    g.lineTo(cut - .12 * (bottom - y + pad), bottom + 1 + pad)
    g.lineTo(76, bottom + 1 + pad)
    g.closePath()
    g.clip()
    g.drawImage(layer.canvas, 80, top - pad, 650, Math.ceil(pitch) + 2 * pad)
    g.restore()
    return [x, y]
  }

  function add(points, width, time, ink) {
    let p = [points[0]],
      len = [0],
      d = 0
    for (let j = 0; j < points.length - 1; j++) {
      let a = points[max(0, j - 1)],
        b = points[j],
        c = points[j + 1],
        e = points[min(points.length - 1, j + 2)]
      let n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * .7) + 2
      for (let i = 1; i <= n; i++) {
        let u = i / n
        let q = b.map((x, k) => mix(x, c[k], u * u * (3 - 2 * u)) + .34 * u * (1 - u) * ((1 - u) * (c[k] - a[k]) - u * (e[k] - x)))
        let [x, y] = p.at(-1)
        d += Math.hypot(q[0] - x, q[1] - y)
        len.push(d)
        p.push(q)
      }
    }
    tracks.push({
      a: clock,
      b: clock + time,
      p,
      len,
      d,
      width,
      ink
    })
    clock += time
  }

  function autograph() {
    if (author) {
      for (const { points, duration, width = 2.7, pause = .09 } of companionSignatures[author.name]) {
        add(points.map(([x, y]) => [x, y + 665]), width, duration, '#f6cb80')
        clock += pause
      }
      return
    }
    function sign(arr, time, width = 2.65) {
      add(arr.map(([x, y]) => [x + 306, 665 + y]), width, time, '#f6cb80')
    }
    sign([[4, 42], [29, 40], [61, 38]], .18, 2)
    clock += .13
    sign([[122, 27], [135, 13], [133, 5], [121, 3], [103, 11], [87, 26], [78, 43], [80, 54], [90, 57], [104, 53], [123, 40], [132, 33], [130, 30], [121, 37], [116, 47], [122, 51], [131, 47], [137, 38], [135, 32], [129, 31], [130, 35], [139, 40], [153, 31], [161, 32], [156, 31], [147, 36], [140, 46], [143, 51], [153, 45], [180, 5], [182, 0], [177, 4], [155, 43], [155, 49], [165, 46], [184, 33], [181, 29], [173, 34], [167, 43], [168, 49], [178, 48], [192, 37], [199, 30], [202, 34], [205, 44], [213, 45], [231, 36]], 1.42)
    clock += .076
    sign([[215, 25], [201, 38], [191, 51]], .13)
    clock += .125
    sign([[88, 72], [123, 64], [181, 57], [233, 55], [249, 57], [222, 62]], .38, 1.8)
  }

  function trace(q, t) {
    if (q.parts) return reveal(q, t)
    let {
        p,
        len,
        d,
        width,
        ink,
        a,
        b
      } = q,
      f = cl((t - a) / (b - a)),
      to = d * (.25 * f + .75 * ease(f)),
      point = p[0]
    for (let i = 1; i < p.length; i++) {
      let [x, y] = p[i - 1],
        [u, v] = p[i],
        k = cl((to - len[i - 1]) / (len[i] - len[i - 1] || 1)),
        r = len[i] / d
      let weight = (.64 + .47 * Math.abs(sin(Math.atan2(v - y, u - x)))) * (.64 + .42 * sin(3.07 * r) + .09 * cos(r * 9))
      if (v - y < 0 && u > x) weight *= .73
      point = [mix(x, u, k), mix(y, v, k)]
      line(x, y, ...point, ink, width * weight)
      if (k < 1) break
    }
    return point
  }

  function drawScript(t) {
    g = dry
    if (drawn && tracks[drawn - 1].b > t) resetDry()
    while (drawn < tracks.length && tracks[drawn].b <= t) trace(tracks[drawn++], t)
    g = main
    g.drawImage(dry.canvas, 0, 0, 800, 1000)
    if (!tracks.length) return
    const here = tracks[drawn],
      before = tracks[drawn - 1]
    let pt,
      up = 0
    if (here && t >= here.a) {
      pt = trace(here, t)
    } else if (!before) {
      let k = ease(t / 1.02)
      pt = [mix(970, here.p[0][0], k), mix(103, here.p[0][1], k) - 94 * sin(k * pi)]
      up = 1 - k
    } else if (!here) {
      let k = ease((t - written - .1) / .83)
      pt = [mix(before.p.at(-1)[0], 1180, k), mix(before.p.at(-1)[1], 522, k) - 50 * sin(pi * k)]
      up = cl((t - written) * 4)
    } else {
      let start = before.p.at(-1),
        end = here.p[0],
        dt = here.a - before.b,
        k = ease((t - before.b) / dt)
      up = min(1, dt * 3) * sin(k * pi)
      pt = [mix(start[0], end[0], k), mix(start[1], end[1], k) - 60 * up]
    }
    let [x, y] = pt
    let pivot = here?.parts && t >= here.a ? -.00165 * (y - here.cy) : 0
    if (t < written + 1.12) {
      g.save()
      g.globalAlpha = 1 - ease((t - written - .36) / .61)
      g.translate(x, y)
      g.rotate(-.77 + pivot + .072 * sin(t * 2.4) + .0002 * (x - 350) - .18 * up)
      g.save()
      g.translate(-9 - up * 16, 18 + 13 * up)
      g.globalAlpha *= .28
      g.scale(1, .8)
      path('M0 0L100 -20L450 -24Q489 0 450 24L100 20Z', '#01030b')
      g.restore()
      if (!up) {
        glow(0, 0, 25, '#f9b85180')
        star(0, 0, 5, '#fff5ca')
      }
      g.drawImage(pen.canvas, -6, -46, 528, 92)
      g.restore()
    }
  }

  function press(t) {
    let dt = t - hit,
      x = 644,
      y = 710
    if (dt >= 0) {
      g.save()
      g.globalAlpha = ease((dt - .32) / .16)
      g.translate(x, y)
      g.scale(.94, .94)
      g.drawImage(seal.canvas, -75, -75, 150, 150)
      g.restore()
      if (dt < 1.2) {
        let k = cl(dt / 1.2)
        g.save()
        g.globalAlpha = (1 - k) ** 2
        dot(x, y, 60 + 65 * sqrt(k), null, '#ffda8b', 1.6)
        for (let i = 0; i < 31; i++) {
          let a = 2.4 * i,
            r = 58 + (28 + 48 * sin(i * 7) ** 2) * Math.pow(k, .53)
          star(x + r * cos(a), y + r * sin(a) + 25 * k * k, 2 + i % 5, '#ffcf76')
        }
        g.restore()
      }
    }
    if (dt < -.83 || dt > 1.03) return
    let enter = cl(1 + dt / .82),
      lift = ease((dt - .32) / .65),
      z = 1 - enter ** 2.6 + lift
    g.save()
    g.globalAlpha = cl(enter * 4) * (1 - lift)
    g.translate(x + 164 * z, y - 258 * z)
    g.scale(1 + .35 * z, 1 + .35 * z)
    g.rotate(.22 * z - .06)
    glow(0, 15 + 32 * z, 127, '#01030cdc')
    g.drawImage(stamp.canvas, -125, -300, 250, 380)
    g.restore()
  }

  function render(seconds) {
    const t = min(total, max(0, seconds))
    g = main
    g.save()
    // The editor drew on a full viewport. Leave room above and to the right
    // for the full pen as it travels beyond the edge of the sheet.
    const scaleY = canvas.height / (1000 + margin.top)
    g.setTransform(canvas.width / (800 + margin.right), 0, 0, scaleY, 0, margin.top * scaleY)
    g.lineCap = g.lineJoin = 'round'
    g.clearRect(0, -margin.top, 800 + margin.right, 1000 + margin.top)
    const shake = t > hit ? sin((t - hit) * 82) * Math.exp(-23 * (t - hit)) * 6 : 0
    g.translate(0, shake)
    for (let y of rows) line(99, y, 701, y, '#d9b77936', 1)
    drawScript(t)
    press(t)
    g.restore()
  }
  return {
    setup,
    render
  }
}
