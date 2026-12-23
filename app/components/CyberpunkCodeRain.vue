<script setup lang="ts">
import { creatorRainTerms, rainContent, type RainAgent } from '~/constants/rain-content'
import { createRainSampler } from '~/utils/rain-sampler'
import { createStarPoints, drawStars, star } from '~/utils/report/stars'

const props = withDefaults(defineProps<{ agent?: RainAgent, transient?: boolean }>(), { agent: 'all' })
const canvas = useTemplateRef('canvas')
const { characters } = rainContent.basic
const blue = ['#e0f1ff', '#90ceff', '#549aff', '#6366f1', '#785aff', '#4338ca']
const purple = ['#f9deff', '#d8a1ff', '#bd72ff', '#a855f7', '#8654f9', '#4338ca']

function pick<T>(items: ArrayLike<T>) {
  return items[Math.floor(Math.random() * items.length)]!
}

// Cache two small lights. Stretching them along a stream keeps the glow local.
function createGlow(color: string) {
  const glow = document.createElement('canvas')
  glow.width = glow.height = 96
  const ctx = glow.getContext('2d')!
  const light = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  light.addColorStop(0, color)
  light.addColorStop(0.35, color + '60')
  light.addColorStop(1, color + '00')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 96, 96)
  return glow
}

onMounted(() => {
  const surface = canvas.value!
  const ctx = surface.getContext('2d')
  if (!ctx) return

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const blueGlow = createGlow('#365fff')
  const purpleGlow = createGlow('#7246eb')
  let stars: ReturnType<typeof createStarPoints> = []
  let glint: { x: number, y: number, start: number } | undefined
  let time = 0
  let width = 0
  let height = 0
  let mobile = false
  let frame = 0
  let lastTime = 0

  function createStream(step: number, speed: number, opacity: number) {
    const maxLength = Math.min(54, Math.max(18, height / step))
    const length = Math.round(maxLength * (0.4 + Math.random() * 0.6))
    const colors = Math.random() < 0.7 ? blue : purple

    return {
      x: 0,
      offset: Math.random() * 0.32 - 0.16,
      y: Math.random() * (height + length * step),
      speed: speed * (0.7 + Math.random() * 0.65),
      opacity: opacity * (0.72 + Math.random() * 0.28),
      glow: colors === blue ? blueGlow : purpleGlow,
      nextChange: Math.random() * 0.3,
      glyphs: Array.from({ length }, (_, i) => ({
        text: pick(characters),
        color: i === 0 && Math.random() < 0.11 ? '#22d3ee' : colors[Math.ceil(5 * (i / length) ** 0.65)]!,
        alpha: (1 - i / length) ** 1.25,
      })),
    }
  }

  const rainFont = (size: number) => `600 ${size}px ui-monospace, Menlo, Consolas, monospace`

  function createLayer(size: number, speed: number, opacity: number) {
    return {
      size, speed, opacity, step: size * 1.22,
      font: rainFont(size),
      streams: [] as ReturnType<typeof createStream>[],
      count: 0,
    }
  }

  const far = createLayer(10, 30.8, 0.4)
  const middle = createLayer(14, 71.5, 0.9)
  const near = createLayer(18, 127.6, 1)
  const layers = [far, middle, near]
  const columns = [middle, far, near, far, middle, far, middle, far]

  const sampler = createRainSampler()
  const wordSize = middle.size * 1.15
  const wordFont = rainFont(wordSize)
  const cycleSeconds = 8
  const readSeconds = 2
  const travelSeconds = (cycleSeconds - readSeconds) / 2
  const widths = new Map<string, number>()
  ctx.font = wordFont
  for (const text of props.transient ? [] : sampler.words) {
    widths.set(text, Math.ceil(ctx.measureText(text).width))
  }

  let laneWidth = 0
  let readingCenter = 0
  let drift = 0
  const drops: ReturnType<typeof createDrop>[] = []

  function creatorWidth() {
    return mobile ? width / 2 : laneWidth - wordSize
  }

  function fitsLane(text: string) {
    const limit = creatorRainTerms.items.includes(text) ? creatorWidth() : laneWidth - wordSize
    return widths.get(text)! <= limit
  }

  function isVisible(text: string): boolean {
    for (const drop of drops) {
      if (drop.text === text) return true
    }
    return false
  }

  function createDrop(elapsed: number, opening?: string, nextDelay = 0) {
    const text = opening ?? sampler.sample(props.agent, laneWidth - wordSize, widths, isVisible, creatorWidth())?.text ?? ''
    if (opening) sampler.remember(opening)
    return {
      text, elapsed, nextDelay,
      radius: Math.hypot(widths.get(text) ?? 0, wordSize) / 2 + 4,
      delay: Math.random() * 0.48,
      angle: (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.5) * Math.PI,
      spin: (Math.random() < 0.5 ? -1 : 1) * (0.85 + Math.random() * 0.9) * 2 * Math.PI,
      offset: opening ? 0.1 : Math.random() * (mobile ? 0.45 : 0.65),
      exitOffset: Math.random(),
      color: Math.random() < 0.54 ? blue[0]! : purple[0]!,
    }
  }

  const drawWords = (delta: number) => {
    ctx.save()
    ctx.font = wordFont
    ctx.strokeStyle = '#080812cc'
    ctx.lineWidth = 3
    ctx.lineJoin = 'round'
    for (let i = 0; i < drops.length; i++) {
      let drop = drops[i]!
      drop.elapsed += delta
      if (drop.elapsed >= cycleSeconds) {
        drop = createDrop(drop.elapsed - cycleSeconds - drop.nextDelay)
        drops[i] = drop
      }
      const { elapsed, delay, radius } = drop
      if (!drop.text || elapsed < delay) continue

      // Only the approach varies with the spawn delay. Keep the reading interval
      // horizontal and match its slow vertical speed at both transitions.
      const approach = Math.max(0, (travelSeconds - elapsed) / (travelSeconds - delay))
      const exitTime = Math.max(0, (elapsed - travelSeconds - readSeconds) / travelSeconds)
      const exit = exitTime ** 2
      const angle = drop.angle * approach ** 2 * (3 - 2 * approach) + drop.spin * exit
      const offset = drop.offset + (drop.exitOffset - drop.offset) * exit
      const x = radius + offset * Math.max(0, laneWidth - 2 * radius)
      const y = readingCenter + drift * (elapsed - cycleSeconds / 2)
        - approach ** 2 * (readingCenter + radius - drift * (cycleSeconds / 2 - delay))
        + exit * (height - readingCenter + radius - drift * cycleSeconds / 2)
      const progress = (y + radius) / (height + 2 * radius)

      ctx.save()
      ctx.translate(i % 2 ? width - x : x, y)
      if (!motion.matches) {
        ctx.rotate(angle)
        if (exitTime > 0) {
          const scale = 1 - 0.75 * exit * (3 - 2 * exitTime)
          ctx.scale(scale, scale)
        }
      }
      ctx.globalAlpha = Math.min(1, progress * 5, (1 - progress) * 4) * (1 - exit)
      ctx.fillStyle = drop.color
      ctx.strokeText(drop.text, 0, 0)
      ctx.fillText(drop.text, 0, 0)
      ctx.restore()
    }
    ctx.restore()
  }

  const draw = (delta: number) => {
    ctx.clearRect(0, 0, width, height)
    for (const layer of layers) {
      const { size, step } = layer
      ctx.font = layer.font
      for (const stream of layer.streams) {
        const { glyphs, x } = stream
        if (layer === far && Math.abs(x - width / 2) < width * 0.22) continue
        stream.y += stream.speed * delta
        if (stream.y > height + glyphs.length * step) {
          stream.y = -step
        }
        stream.nextChange -= delta
        if (stream.nextChange <= 0) {
          const index = Math.floor(Math.random() * glyphs.length)
          const glyph = glyphs[index]!
          glyph.text = pick(characters)
          // Only one fading glyph can leave a glint at a time.
          const y = stream.y - index * step
          if (!glint && !motion.matches && glyph.alpha < .55 && y > 0 && y < height && Math.random() < .04) {
            glint = { x, y, start: time }
          }
          stream.nextChange = 0.09 + Math.random() * 0.24
        }

        if (layer === near || (layer === middle && !mobile)) {
          ctx.globalAlpha = stream.opacity * 0.9
          ctx.drawImage(stream.glow, x - size, stream.y - size * 2.8, size * 2, size * 4.2)
          ctx.globalAlpha = stream.opacity * 0.35
          ctx.drawImage(stream.glow, x - size * 1.4, stream.y - size * 17, size * 2.8, size * 19)
        }

        for (let i = 0; i < glyphs.length; i++) {
          const y = stream.y - i * step
          if (y < -size) break
          if (y > height + size) continue
          const glyph = glyphs[i]!
          ctx.globalAlpha = stream.opacity * glyph.alpha
          ctx.fillStyle = glyph.color
          ctx.fillText(glyph.text, x, y)
        }
      }
    }
    time += delta
    drawStars(ctx, stars, width, height, time, 'rain')
    if (glint) {
      const age = (time - glint.start) / 1.4
      if (age >= 1 || motion.matches) glint = undefined
      else {
        ctx.fillStyle = '#dbeeff'
        star(ctx, glint.x, glint.y, 4, .6 * Math.sin(Math.PI * Math.sqrt(age)))
      }
    }
    if (!props.transient) drawWords(delta)
  }

  function tick(now: number) {
    const elapsed = now - lastTime
    if (elapsed >= 1000 / (mobile ? 30 : 60) - 1) {
      draw(Math.min(elapsed, 64) / 1000)
      lastTime = now
    }
    frame = requestAnimationFrame(tick)
  }

  function syncPlayback() {
    cancelAnimationFrame(frame)
    if (document.hidden) return
    if (motion.matches) return draw(0)
    lastTime = performance.now()
    frame = requestAnimationFrame(tick)
  }

  const resize = () => {
    const w = surface.clientWidth
    const h = surface.clientHeight
    if (!w || !h) return
    const viewportHeight = Math.min(h, window.innerHeight)
    mobile = w < 768 || (h < 540 && window.matchMedia('(pointer: coarse)').matches)
    readingCenter = viewportHeight / 2
    drift = mobile ? 8 : Math.max(14, viewportHeight * 0.025)
    // Narrow screens have little space beside the selector. Use the gap above it.
    const actions = mobile && surface.parentElement?.querySelector('.prompt-actions')
    if (actions) {
      const gap = parseFloat(getComputedStyle(actions).paddingTop)
      const midpoint = actions.getBoundingClientRect().top - surface.getBoundingClientRect().top + gap / 2
      if (Math.abs(midpoint - readingCenter) < viewportHeight * 0.1) readingCenter = midpoint
    }
    const dpr = Math.min(window.devicePixelRatio, mobile ? 1.5 : 2, Math.sqrt(5_000_000 / (w * h)))
    const pixels = Math.round(w * dpr)
    if (width === w && height === h && surface.width === pixels) return
    width = w
    const previousHeight = height
    height = h
    stars = createStarPoints(Math.min(mobile ? 80 : 220, Math.max(44, Math.round(w * h / (mobile ? 4900 : 4000)))))
    glint = undefined
    surface.width = pixels
    surface.height = Math.round(h * dpr)
    ctx.scale(dpr, dpr)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // Keep existing columns and their phase when resizing the hero.
    const spacing = mobile ? 11 : 8
    for (const layer of layers) layer.count = 0
    for (let i = 0; (i + 1) * spacing < width - 4; i++) {
      const layer = columns[i % columns.length]!
      const index = layer.count++
      let stream = layer.streams[index]
      if (stream) {
        const tail = stream.glyphs.length * layer.step
        stream.y *= (height + tail) / (previousHeight + tail)
      } else {
        stream = createStream(layer.step, layer.speed, layer.opacity)
        layer.streams.push(stream)
      }
      stream.x = (i + 1 + stream.offset) * spacing
    }
    for (const layer of layers) layer.streams.length = layer.count
    if (props.transient) return draw(0)

    // Stagger the two sides so words take turns passing the reading point.
    laneWidth = width * (mobile ? 0.32 : 0.24)
    const perSide = Math.round(width / (mobile ? 550 : 440))
    const count = 2 * Math.max(1, Math.min(4, Math.floor(viewportHeight / 165), perSide))
    if (drops.length !== count) {
      const initial = drops.length === 0 && creatorRainTerms.opening.every(fitsLane)
      const interval = cycleSeconds / count
      drops.length = 0
      for (let i = 0; i < count; i++) {
        if (initial) {
          // Start both sides together, then stagger the right side on its first wrap.
          const elapsed = (travelSeconds + (i - i % 2) * interval) % cycleSeconds
          drops.push(createDrop(elapsed, creatorRainTerms.opening[i], i % 2 ? interval : 0))
        } else {
          drops.push(createDrop(i * interval))
        }
      }
    } else {
      for (const [i, drop] of drops.entries()) {
        if (!fitsLane(drop.text)) drops[i] = createDrop(drop.elapsed)
      }
    }
    draw(0)
  }

  const observer = new ResizeObserver(resize)
  observer.observe(surface)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', syncPlayback)
  motion.addEventListener('change', syncPlayback)
  resize()
  syncPlayback()

  onBeforeUnmount(() => {
    cancelAnimationFrame(frame)
    observer.disconnect()
    window.removeEventListener('resize', resize)
    document.removeEventListener('visibilitychange', syncPlayback)
    motion.removeEventListener('change', syncPlayback)
  })
})
</script>

<template>
  <canvas ref="canvas" aria-hidden="true" />
</template>

<style scoped>
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  mask-image: radial-gradient(ellipse 57% 55% at 50% min(43%, 380px),
    #0003 20%, #0004 47%, #0007 69%, #000 94%);
}
</style>
