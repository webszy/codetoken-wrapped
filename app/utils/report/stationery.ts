// One logical sheet matches the editor's 800 × 1000 coordinate system.
// Canvas text, charts, embossing and downloaded prints share this space.
type Paint = string | CanvasGradient
type Point = readonly [number, number]
export const cream = '#ffefce'
export const gold = '#ebc381'
export const blue = '#b8cddf'
const tau = Math.PI * 2

export function engrave(ctx: CanvasRenderingContext2D) {
  function gradient(x: number, y: number, u: number, v: number, ...colors: string[]) {
    const g = ctx.createLinearGradient(x, y, u, v)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  const foil = gradient(35, 120, 740, 830, '#95703b', '#ffe3a0', '#d7a456', '#fff1bf', '#bd8640', '#fddfa0')
  function wash(x: number, y: number, r: number, color: string) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
    glow.addColorStop(0, color)
    glow.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = glow
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  function draw(shape: Path2D, fill?: Paint, stroke?: Paint, weight = 1) {
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill(shape)
    }
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = weight
      ctx.stroke(shape)
    }
  }
  function line(x: number, y: number, u: number, v: number, paint: Paint = foil, weight = 1) {
    const path = new Path2D()
    path.moveTo(x, y)
    path.lineTo(u, v)
    draw(path, undefined, paint, weight)
  }
  function circle(x: number, y: number, r: number, fill?: Paint, stroke?: Paint, weight = 1) {
    const path = new Path2D()
    path.arc(x, y, r, 0, tau)
    draw(path, fill, stroke, weight)
  }
  function star(x: number, y: number, size: number, paint: Paint = cream) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    draw(new Path2D('M0 -1.32Q.065 -.09 1 0Q.065 .09 0 1.32Q-.065 .09 -1 0Q-.065 -.09 0 -1.32'), paint)
    ctx.restore()
  }
  function label(value: string, x: number, y: number, size: number, color: Paint = cream, font = 'ReportSerif', space = 0, max = 720, align: CanvasTextAlign = 'center') {
    ctx.save()
    ctx.font = size + 'px ' + font + ', Georgia, serif'
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = align
    ctx.fillStyle = color
    ctx.letterSpacing = space + 'px'
    ctx.fillText(value, align === 'center' ? x + space / 2 : x, y, max)
    ctx.restore()
  }
  function flanks(x: number, y: number, gap: number, width: number) {
    for (const d of [-1, 1]) {
      const start = x + gap * d
      const end = start + width * d
      line(start, y, end, y, gradient(start, y, end, y, '#f5cd8dc0', '#efc07915'))
      star(start, y, 4, gold)
      circle(end, y, 1.5, gold)
    }
  }
  function ticks(x: number, y: number, radius: number, count: number, length: number) {
    ctx.save()
    ctx.translate(x, y)
    for (let i = 0; i < count; i++) {
      ctx.rotate(tau / count)
      line(0, radius, 0, radius + length * (i % 5 ? .38 : 1), i % 5 ? '#f7d59688' : gold, 1.1)
    }
    ctx.restore()
  }

  function frame(image: HTMLImageElement, page: number, personal = false) {
    ctx.drawImage(image, 0, 0, 800, page === 2 ? 1092 : 1000)
    wash(362, 154, 500, '#5589ba32')
    wash(455, 695, 390, '#477da32e')
    wash(10, 390, 360, '#598ab415')
    // Restrict dust to the unprinted margins on the denser pages.
    let seed = 64
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    for (let i = 0; i < 1500; i++) {
      const x = random() * 800
      const y = random() * 840
      const edge = x < 61 || x > 739 || y < 80 || y > 762
      const nearSky = page === 1 && y < 480 && Math.abs(x - 400) > 134
      ctx.globalAlpha = random() ** 1.5 * (edge || nearSky ? .95 : .17)
      const r = .27 + random() ** 4 * 1.35
      circle(x, y, r, i % 3 ? cream : blue)
    }
    ctx.globalAlpha = 1
    const shade = gradient(0, 911, 0, 1000, '#070e1c00', '#070d19d9', '#070d19')
    ctx.fillStyle = shade
    ctx.fillRect(0, 911, 800, 89)
    ctx.lineWidth = 1.7
    ctx.strokeStyle = foil
    ctx.strokeRect(15, 15, 770, 970)
    ctx.lineWidth = .8
    ctx.strokeRect(23, 23, 754, 954)
    for (const x of [0, 800]) {
      for (const y of [0, 1000]) {
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(x ? -1 : 1, y ? -1 : 1)
        draw(new Path2D('M15 136Q23 41 108 23M23 108Q41 23 136 15M23 76Q45 43 76 23M15 55Q38 53 55 15'), undefined, gold, 1.3)
        for (let i = 0; i <= 6; i++) {
          const a = i * Math.PI / 12
          const u = 23 + Math.cos(a) * 41
          const v = 23 + Math.sin(a) * 41
          line(23, 23, u, v, gold, .9)
          circle(u, v, 1.7, gold)
        }
        star(23, 23, 12)
        star(56, 56, 7, gold)
        circle(22, 136, 2.4, gold)
        circle(136, 22, 2.4, gold)
        ctx.restore()
      }
      const edge = x ? 781 : 19
      for (const y of [265, 735]) star(edge, y, 6, gold)
      star(edge, 500, 11, gold)
      for (const y of [465, 535]) circle(edge, y, 2, cream)
    }
    flanks(400, 949, 202, 72)
    label((personal ? 'CODETOKEN    /    ' : 'CODETOKEN    ·    PREVIEW    /    ') + String(page).padStart(2, '0'), 400, 956, 17, gold, 'Georgia', 3.3, 370)
  }
  function constellation(points: Point[]) {
    points.forEach(([x, y], i) => {
      const next = points[i + 1]
      if (next) line(x, y, ...next, '#ebbf7480')
      wash(x, y, 11, '#e8b25b40')
      if (i % 3 === 1) star(x, y, 6, gold)
      else circle(x, y, 2.3, cream)
    })
  }
  function moon(x: number, y: number, r: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(r / 32, r / 32)
    const light = gradient(-22, -22, 12, 32, '#c18c48', '#fff1b7', '#f9cd80', '#aa7137', '#ffe4a3')
    const crescent = new Path2D('M9 -31A32 32 0 1 0 30 13A29 29 0 0 1 9 -31')
    draw(crescent, light, '#fff2be', .8)
    star(17, -10, 7)
    star(26, -19, 2.8, gold)
    ctx.restore()
  }
  return { ctx, foil, gradient, wash, draw, line, circle, star, label, flanks, ticks, frame, constellation, moon }
}

export type Print = ReturnType<typeof engrave>
