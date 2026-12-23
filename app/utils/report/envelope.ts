import { createNightSky } from './artwork'
import { createEnvelopeSound } from './sound'

const revealTime = 4.58
const duration = 5.36

export function createEnvelopeScene(root: HTMLElement, onReveal: () => void) {
  const part = (name: string) => root.querySelector<HTMLElement>(`.${name}`)!
  const sky = createNightSky(root.querySelector<HTMLCanvasElement>('.sky')!)
  const intro = part('intro')
  const stage = part('stage')
  const lid = part('lid')
  const hinge = part('hinge')
  const outer = part('outer')
  const face = part('face')
  const stock = part('stock')
  const seal = part('seal')
  const hand = part('hand')
  const flash = part('flash')
  const letter = part('letter')
  const shine = part('shine')
  const sound = createEnvelopeSound()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  let width = 0
  let height = 0
  let envelope: DOMRect
  let cardWidth = 0
  let frameId = 0
  let startedAt: number | undefined
  let elapsed = 0
  let lastSkyFrame = 0

  function position(time: number) {
    const progress = (from: number, to: number) => {
      const t = Math.max(0, Math.min(1, (time - from) / (to - from)))
      return t ** 2 * (3 - 2 * t)
    }

    // Press the seal, tilt the flap, then slide the envelope out from under the card.
    const press = 5 * (progress(.9, 1.4) - progress(1.4, 1.64))
    const unseal = progress(1.41, 1.73)
    const flip = progress(1.83, 2.88)
    const draw = progress(2.72, 4.48)
    const down = envelope.height * .31 * flip + (height * .6 + envelope.height * .76) * draw + press
    stage.style.setProperty('--drop', down + 'px')
    lid.style.zIndex = flip > .49 ? '1' : '6'
    face.style.opacity = String(1 - progress(1.45, 1.82))
    stock.style.opacity = String(progress(1.42, 1.75))
    seal.style.opacity = String(1 - progress(1.5, 1.8))
    hinge.style.transform = `rotateX(${unseal * 9 + flip * 166}deg)`
    outer.style.filter = `brightness(${1 + unseal * .09 + .4 * Math.sin(flip * Math.PI)})`

    // All hand positions use the 1610 × 977 envelope artwork as their coordinate space.
    const approach = progress(0, .84)
    const cut = progress(.84, 1.46)
    const lift = progress(1.46, 1.76)
    const retreat = progress(1.75, 2.56)
    const startX = 1700 + Math.max(0, width / envelope.width - 1) * 805
    const x = startX + (1040 - startX) * approach - 492 * cut - 28 * lift + (startX - 520) * retreat
    const y = 720 - 163 * approach + 18 * cut - 25 * lift + 200 * retreat
    const angle = 14 - 10 * approach - cut + 1.6 * lift + 11 * retreat
    const scale = (width < 620 ? .85 : 1) + .06 * (1 - approach) + .065 * retreat
    hand.style.opacity = time > 0 && time < 2.56 ? '1' : '0'
    hand.style.transform = `translate(calc(${x * envelope.width / 1610}px - 1.76%), calc(${y * envelope.height / 977}px - 43.36%)) rotate(${angle}deg) scale(${scale})`
    flash.style.opacity = String(.78 * (progress(1.35, 1.49) - progress(1.49, 1.99))
      + .45 * (progress(2.45, 2.9) - progress(2.9, 3.6)))
    intro.style.opacity = String(1 - progress(.8, 1.8))

    const rise = progress(2.35, 3.9)
    const zoom = progress(3.32, 4.56)
    const settle = progress(4, 4.81)
    const initialScale = Math.min(.83, envelope.width * .385 / cardWidth)
    const offset = height * .474 - envelope.top - envelope.height / 2
    const top = envelope.height * .23 * (1 - rise) + offset * rise - 16 * Math.sin(settle * Math.PI)
    letter.style.opacity = String(progress(2.28, 2.48))
    letter.style.transform = `translateY(${top}px) scale(${initialScale + (1 - initialScale) * zoom})`
    letter.style.zIndex = draw > .7 ? '7' : '2'
    shine.style.transform = `translateX(${-110 + 220 * progress(4.24, 5.31)}%)`
  }

  function tick(now: number) {
    const reduced = reducedMotion.matches
    const playing = startedAt !== undefined
    if (startedAt !== undefined) {
      const previous = elapsed
      elapsed = reduced ? duration : Math.max(0, (now - startedAt) / 1000)
      sound.update(elapsed)
      position(elapsed)
      if (previous < revealTime && elapsed >= revealTime) onReveal()
      if (elapsed >= duration) startedAt = undefined
    }
    if (playing || reduced || now - lastSkyFrame >= 40) {
      sky.draw(reduced ? 0 : now / 1000, elapsed)
      lastSkyFrame = now
    }
    frameId = reduced ? 0 : requestAnimationFrame(tick)
  }

  function syncPlayback() {
    cancelAnimationFrame(frameId)
    frameId = 0
    if (document.hidden) return
    lastSkyFrame = -100
    tick(performance.now())
  }

  function resize() {
    width = root.clientWidth
    height = root.clientHeight
    // The entrance transforms the stage. Measure its resting layout for the knife and orbits.
    envelope = new DOMRect(0, stage.offsetTop - stage.offsetHeight / 2, stage.offsetWidth, stage.offsetHeight)
    cardWidth = letter.offsetWidth
    sky.resize(envelope)
    position(elapsed)
    syncPlayback()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(root)
  observer.observe(stage)
  document.addEventListener('visibilitychange', syncPlayback)
  reducedMotion.addEventListener('change', resize)
  resize()

  return {
    setSound: sound.setEnabled,
    play() {
      if (!reducedMotion.matches) sound.start()
      startedAt = performance.now()
      if (!frameId) tick(startedAt)
    },
    reset() {
      sound.stop()
      startedAt = undefined
      elapsed = 0
      position(0)
      if (!reducedMotion.matches) stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 390 })
    },
    dispose() {
      observer.disconnect()
      document.removeEventListener('visibilitychange', syncPlayback)
      reducedMotion.removeEventListener('change', resize)
      cancelAnimationFrame(frameId)
      sound.stop()
    },
  }
}
