// The exported example uses the same star field and activity pattern on every replay.
export function randomSequence(seed: number) {
  return () => {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }
}

export function star(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, opacity = 1) {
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

// A shared seed keeps the same stars in place as the code gives way to the report.
export function createStarPoints(count: number) {
  const random = randomSequence(172)
  return Array.from({ length: count }, () => ({
    x: random(), y: random(), size: random(), speed: random(),
  }))
}

export function drawStars(
  ctx: CanvasRenderingContext2D, points: ReturnType<typeof createStarPoints>,
  width: number, height: number, time: number, mode: 'report' | 'rain' = 'report',
) {
  const rain = mode === 'rain'
  ctx.save()
  for (const { x, y, size, speed } of points) {
    const brightness = .65 + .35 * Math.sin(time * (.4 + speed) + x * 130)
    const px = x * width + Math.cos(time * .3 + speed * 30) * 3
    const py = ((y * height - time * 3 * speed) % height + height) % height
    if (rain) {
      ctx.fillStyle = speed > .82 || size > .995 ? '#e9c58c' : speed > .42 ? '#b9dcff' : '#f2f7ff'
    }
    else {
      ctx.fillStyle = speed > .47 ? '#ffcf82' : '#dbedff'
    }
    if (size > (rain ? .975 : .962)) {
      star(ctx, px, py, 3 + size * (rain ? 3 : 5), brightness * .73 + (rain ? .16 : 0))
    }
    else {
      // The rain's radial mask already softens the stars behind the copy.
      ctx.globalAlpha = rain ? (.36 + .6 * size) * brightness : (.16 + .66 * size ** 2) * brightness
      ctx.beginPath()
      ctx.arc(px, py, rain ? .7 + size ** 2 : .42 + 1.2 * size ** 3, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}
