import { createInk } from '~/utils/report/ink'
import type { prepareBook } from '~/utils/report/letter-book'

type Book = Awaited<ReturnType<typeof prepareBook>>

export function useLetterPlayback() {
  const sheet = useTemplateRef<HTMLCanvasElement>('sheet')
  const writing = useTemplateRef<HTMLCanvasElement>('writing')
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const writingNow = ref(false)
  const paused = ref(false)
  const margin = { top: 300, right: 800 }
  let book: Book
  let ink: ReturnType<typeof createInk>
  let frame = 0
  let previous = 0
  let seconds = 0
  let duration = 0
  let fade: Animation | undefined
  let token = 0
  const shown = new Set<string>()
  let printed = 1
  let resizeTimer: ReturnType<typeof setTimeout>
  let observer: ResizeObserver | undefined

  function skip() {
    if (!writingNow.value) return
    cancelAnimationFrame(frame)
    ink.render(duration)
    writingNow.value = false
    paused.value = false
  }

  function tick(now: number) {
    if (previous) seconds += Math.min(.12, (now - previous) / 1000)
    previous = now
    if (seconds >= duration) return skip()
    ink.render(seconds)
    frame = requestAnimationFrame(tick)
  }

  function schedule() {
    cancelAnimationFrame(frame)
    previous = 0
    if (writingNow.value && !paused.value && !document.hidden) frame = requestAnimationFrame(tick)
  }

  function pause() {
    paused.value = !paused.value
    schedule()
  }

  function sizeWriting() {
    const layer = writing.value!
    const overhang = !!book.pages[printed - 3]
    const width = overhang ? 1 + margin.right / 800 : 1
    const height = overhang ? 1 + margin.top / 1000 : 1
    layer.style.width = width * 100 + '%'
    layer.style.height = height * 100 + '%'
    layer.style.top = overhang ? -(margin.top / 10) + '%' : '0'
    layer.width = Math.round(sheet.value!.width * width)
    layer.height = Math.round(sheet.value!.height * height)
  }

  // Supersample fine gold rules even on single-density screens.
  // Resize once at rest, without restarting the pen or advancing the reader.
  function fit() {
    const width = Math.min(1600, Math.round(sheet.value!.clientWidth * Math.max(2, window.devicePixelRatio)))
    if (!width || width === sheet.value!.width) return false
    sheet.value!.width = width
    sheet.value!.height = Math.round(width * 1.25)
    sizeWriting()
    book.paint(printed, sheet.value!, writing.value!, ink)
    if (book.pages[printed - 3]) ink.render(writingNow.value ? seconds : duration)
    return true
  }

  function paint(page: number) {
    cancelAnimationFrame(frame)
    printed = page
    sizeWriting()
    paused.value = false
    seconds = 0
    duration = book.paint(page, sheet.value!, writing.value!, ink)
    // A signature belongs to its writer, even when rotation changes the page count.
    const leaf = book.pages[page - 3]
    const cues: string[] = []
    if (leaf) {
      if (leaf.mode === 'first' || leaf.mode === 'only') cues.push('body')
      if (leaf.mode === 'last' || leaf.mode === 'only') cues.push(leaf.letter.agent)
    }
    writingNow.value = !!duration && !motion.matches && cues.every(cue => !shown.has(cue))
    if (leaf) ink.render(writingNow.value ? 0 : duration)
    for (const cue of cues) shown.add(cue)
    schedule()
  }

  function reflow(edition: Book, target: number) {
    ++token
    fade?.cancel()
    book = edition
    paint(target)
  }

  function reset() {
    ++token
    fade?.cancel()
    shown.clear()
    paint(1)
  }

  // Swapping only the print leaves the surrounding sky, brand and sound untouched.
  async function turn(page: number, commit: () => void, edition: Book = book) {
    const id = ++token
    cancelAnimationFrame(frame)
    const surface = sheet.value!.parentElement!
    if (!motion.matches) {
      fade = surface.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 185, fill: 'forwards', easing: 'ease-in' })
      await fade.finished.catch(() => {})
      if (id !== token) return
      fade.cancel()
    }
    book = edition
    paint(page)
    commit()
    if (!motion.matches) fade = surface.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' })
  }

  function reduceMotion() {
    if (!motion.matches) return
    fade?.finish()
    skip()
  }

  function mount(edition: Book) {
    book = edition
    ink = createInk(writing.value!, margin)
    if (!fit()) reset()
    observer = new ResizeObserver(() => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(fit, 95)
    })
    observer.observe(sheet.value!)
    motion.addEventListener('change', reduceMotion)
    document.addEventListener('visibilitychange', schedule)
  }

  onBeforeUnmount(() => {
    ++token
    observer?.disconnect()
    clearTimeout(resizeTimer)
    cancelAnimationFrame(frame)
    fade?.cancel()
    motion.removeEventListener('change', reduceMotion)
    document.removeEventListener('visibilitychange', schedule)
  })

  return { writingNow, paused, skip, pause, turn, reset, mount, reflow }
}
