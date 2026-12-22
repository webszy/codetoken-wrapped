const turn = 2 * Math.PI
const gold = '#f5d197'
const paper = '#fff1cb'

// The exported example uses the same star field and activity pattern on every replay.
function randomSequence(seed: number) {
  return () => {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, opacity = 1) {
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.translate(x, y)
  ctx.beginPath()
  ctx.moveTo(0, -radius)
  ctx.quadraticCurveTo(radius * .055, -radius * .06, radius * .8, 0)
  ctx.quadraticCurveTo(radius * .055, radius * .06, 0, radius)
  ctx.quadraticCurveTo(-radius * .055, radius * .06, -radius * .8, 0)
  ctx.quadraticCurveTo(-radius * .055, -radius * .06, 0, -radius)
  ctx.fill()
  ctx.restore()
}

export function createNightSky(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const random = randomSequence(172)
  const points = Array.from({ length: 410 }, () => ({
    x: random(), y: random(), size: random(), speed: random(),
  }))
  const sparks = points.slice(0, 160)
  let width = 0
  let height = 0
  let radius = 0
  let envelopeWidth = 0
  let centerY = 0
  let orbit = new Path2D()

  function resize(stage: DOMRect) {
    const ratio = Math.min(window.devicePixelRatio, 2)
    width = canvas.clientWidth
    height = canvas.clientHeight
    canvas.width = width * ratio
    canvas.height = height * ratio
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    centerY = stage.top + stage.height / 2
    envelopeWidth = stage.width
    radius = Math.max(stage.width * .92, Math.min(height * .6, width * .69))

    // Keep the fixed orbits and tick marks in a single reusable path.
    orbit = new Path2D()
    for (const scale of [1, 1.017, 1.22]) {
      orbit.moveTo(radius * scale, 0)
      orbit.ellipse(0, 0, radius * scale, radius * .81 * scale, 0, 0, turn)
    }
    for (let i = 0; i < 360; i++) {
      const x = radius * Math.cos(i * turn / 360)
      const y = radius * .81 * Math.sin(i * turn / 360)
      const length = i % 5 ? .006 : .019
      orbit.moveTo(x, y)
      orbit.lineTo(x * (1 - length), y * (1 - length))
    }
  }

  function draw(time: number, elapsed: number) {
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.translate(width / 2, height / 2)
    ctx.rotate(-.31)
    ctx.strokeStyle = '#d6b17d38'
    ctx.lineWidth = .65
    ctx.stroke(orbit)
    ctx.fillStyle = '#fada92'
    for (let i = 0; i < 12; i++) {
      const angle = i * turn / 12
      star(ctx, radius * Math.cos(angle), radius * .81 * Math.sin(angle), 9, .82)
    }
    ctx.restore()

    for (const { x, y, size, speed } of points) {
      const brightness = .65 + .35 * Math.sin(time * (.4 + speed) + x * 130)
      const px = x * width + Math.cos(time * .3 + speed * 30) * 3
      const py = ((y * height - time * 3 * speed) % height + height) % height
      ctx.fillStyle = speed > .47 ? '#ffcf82' : '#dbedff'
      if (size > .962) {
        star(ctx, px, py, 3 + size * 5, brightness * .73)
      }
      else {
        ctx.globalAlpha = (.16 + .66 * size ** 2) * brightness
        ctx.beginPath()
        ctx.arc(px, py, .42 + 1.2 * size ** 3, 0, turn)
        ctx.fill()
        ctx.globalAlpha = 1
      }
    }
    if (elapsed < 1.35 || elapsed >= 4.9) return
    ctx.fillStyle = '#ffdc8b'
    for (const { x, y, size, speed } of sparks) {
      const age = elapsed - 1.35 - speed * 1.65
      if (age < 0 || age > 1.8) continue
      const distance = envelopeWidth * (.12 + .65 * size) * (1 - Math.exp(-2.5 * age))
      const px = width / 2 + Math.cos(x * turn) * distance
      const py = centerY + Math.sin(x * turn) * distance * .58 - age * 42
      star(ctx, px, py, 2 + y * 6, Math.sin(Math.PI * age / 1.8))
    }
  }

  return { resize, draw }
}

const demo = { tokens: '1.28B', activeDays: 286, streak: 42, sessions: 932 }

export function cardDescription(year: number) {
  return `${year} Codex 年度回顾，演示数据。共 ${demo.tokens} Token，活跃 ${demo.activeDays} 天，最长连续 ${demo.streak} 天，${demo.sessions} 次会话。`
}

export async function createReportCard(year: number, brand: string) {
  const logo = new Image()
  logo.src = '/codetoken-logo.svg'
  // A missing web font should only change the typeface, never prevent opening the letter.
  await Promise.allSettled([
    logo.decode(),
    document.fonts.load('500 40px Unbounded', brand),
    document.fonts.load('42px ReportSong', '年度回顾'),
    document.fonts.load('40px ReportSerif'),
    document.fonts.load('50px ReportItalic'),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = 1350
  canvas.height = 1800
  const ctx = canvas.getContext('2d')!
  const random = randomSequence(172)
  const gradient = ctx.createRadialGradient(650, 753, 80, 610, 770, 1200)
  gradient.addColorStop(0, '#182c45')
  gradient.addColorStop(.5, '#102038')
  gradient.addColorStop(1, '#040913')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1350, 1800)
  for (let i = 0; i < 2300; i++) {
    ctx.fillStyle = `rgba(235,206,150,${random() * .7})`
    const size = random() * 2.9
    ctx.fillRect(random() * 1350, random() * 1800, size, size)
  }
  ctx.strokeStyle = '#ccac75'
  ctx.lineWidth = 2
  ctx.strokeRect(32, 32, 1286, 1736)
  ctx.lineWidth = 1
  ctx.strokeRect(44, 44, 1262, 1712)
  ctx.fillStyle = gold
  for (const x of [44, 1306]) {
    for (const y of [44, 1756]) star(ctx, x, y, 32)
  }

  function label(text: string, x: number, y: number, size: number, font = 'ReportSerif', color = paper, spacing = 0) {
    ctx.fillStyle = color
    ctx.font = `${size}px ${font}, serif`
    ctx.textAlign = 'center'
    ctx.letterSpacing = spacing + 'px'
    ctx.fillText(text, x, y)
  }

  ctx.font = '500 40px Unbounded, sans-serif'
  ctx.letterSpacing = '-1.2px'
  const logoSpace = logo.naturalWidth ? 80 : 0
  const left = (canvas.width - ctx.measureText(brand).width - logoSpace) / 2
  if (logoSpace) ctx.drawImage(logo, left, 97, 60, 60)
  ctx.fillStyle = 'white'
  ctx.fillText(brand, left + logoSpace, 143)
  label(String(year), 675, 298, 167, 'ReportItalic')

  ctx.save()
  ctx.translate(675, 800)
  for (const [radius, opacity] of [[355, .45], [368, .3], [455, .4], [465, .3]] as const) {
    ctx.globalAlpha = opacity
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, turn)
    ctx.stroke()
  }
  ctx.lineCap = 'round'
  const days = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365
  for (let i = 0; i < days; i++) {
    const value = random()
    const length = value ** 2 * (94 + 52 * Math.cos(i / 8) + 30 * random())
    ctx.rotate(turn / days)
    ctx.beginPath()
    ctx.moveTo(0, 284)
    ctx.lineTo(0, 298 + length)
    ctx.lineWidth = 2.8
    ctx.strokeStyle = value > .6 ? gold : '#99b7d3'
    ctx.globalAlpha = .46 + value * .52
    ctx.stroke()
  }
  ctx.restore()
  ctx.fillStyle = paper
  for (let i = 0; i < 12; i++) {
    const angle = i * turn / 12
    star(ctx, 675 + 460 * Math.cos(angle), 800 + 460 * Math.sin(angle), i % 3 ? 13 : 29)
  }
  label('CODEX', 675, 685, 53, 'ReportSerif', gold, 10)
  label(demo.tokens, 675, 850, 171)
  label('TOKENS', 675, 945, 42, 'ReportSerif', gold, 8)
  const metrics = [
    [demo.activeDays, '活跃天数'],
    [demo.streak, '最长连续天数'],
    [demo.sessions, '会话次数'],
  ] as const
  metrics.forEach(([value, name], index) => {
    label(String(value), 265 + index * 410, 1420, 109)
    label(name, 265 + index * 410, 1510, 43, 'ReportSong', gold, 3)
  })
  ctx.strokeStyle = '#dbb475aa'
  ctx.beginPath()
  ctx.moveTo(162, 1600)
  ctx.lineTo(1188, 1600)
  ctx.stroke()
  label('年度回顾  ·  演示数据', 675, 1704, 42, 'ReportSong', gold, 5)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Card export failed')), 'image/png')
  })
}
