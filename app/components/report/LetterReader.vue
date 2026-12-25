<script setup lang="ts">
import { track } from '~/utils/analytics/events'
import type { Engagement } from '../../../shared/wrapped/sharing'
import { annualLevelLabel } from '~/utils/report/annual-level'
import { formatReportNumber, fullReportNumber } from '~/utils/report/format-number'
import { observationAt, part } from '~/utils/report/habits-print'
import LetterCollection from './LetterCollection.vue'
import LetterLedger from './LetterLedger.vue'
import { companionsById } from '~/utils/report/companions'
import type { Companion } from '~/utils/report/letter-data'
import { locateLeaf, readingSize } from '~/utils/report/letter-plan'
import { prepareBook, type LetterEdition } from '~/utils/report/letter-book'

const props = defineProps<{
  edition: LetterEdition
  open: boolean
  engagement?: { data?: Engagement, busy: boolean, failed: boolean, unavailable: boolean }
}>()
const emit = defineEmits<{ ready: [], like: [], share: [], error: [], replay: [], finish: [value: boolean] }>()
const { report, nickname, inbox, owner } = props.edition
const collecting = ref(false)
const collection = owner?.(collecting)
if (collection) watch(collection.readOnly, (locked) => {
  if (locked) collecting.value = false
})
const measure = useTemplateRef('measure')
const { writingNow, paused, mount, skip, pause, turn, reset, reflow } = useLetterPlayback()
const book = shallowRef<Awaited<ReturnType<typeof prepareBook>>>()
const letters = computed(() => book.value?.letters ?? [])
const received = computed(() => collection?.latest.value?.letters ?? letters.value)
const page = ref(1)
const leaf = computed(() => book.value?.pages[page.value - 3])
const introduction = ref(true)
const chartReveal = ref(true)
const total = computed(() => book.value?.titles.length ?? 0)
const last = computed(() => page.value === total.value)
const finished = computed(() => props.open && last.value && !writingNow.value)
const dialog = ref<'details' | 'download' | 'annual' | null>(null)
const { siteName } = useRuntimeConfig().public
const progress = ref(0)
const exportError = ref('')
let printJob: AbortController | undefined
const turning = ref(false)
const exporting = ref(false)
const failed = ref(false)
const navigation = useTemplateRef('navigation')
const observation = shallowRef<ReturnType<typeof observationAt>>()
const folio = (n: number) => String(n).padStart(2, '0')

const analytics = { entry_point: 'reader', agent: report.companions.length === 1 ? report.companions[0] : undefined } as const
const visited = new Set<number>()
const viewedLetters = new Set<Companion>()
let completed = false
let viewed = false

function recordPage() {
  if (!book.value || document.hidden) return
  if (!viewed) {
    viewed = true
    track('report_view', analytics)
  }
  if (!props.open) return
  const page_number = page.value
  if (!visited.has(page_number)) {
    visited.add(page_number)
    track('report_page_view', { ...analytics, page_number })
  }
  const agent = leaf.value?.letter.agent
  if (agent && !viewedLetters.has(agent)) {
    viewedLetters.add(agent)
    track('letter_view', { ...analytics, agent, page_number })
  }
  if (last.value && !completed) {
    completed = true
    track('report_read_complete', { ...analytics, page_number })
  }
}

// Live arrivals can change the inbox and the next export, never the current page order.
function updatedBook() {
  const current = book.value
  const latest = collection?.latest.value
  if (!current || !latest || current.letters === latest.letters) return current
  return current.layout(latest.letters, measure.value!.clientWidth)
}

if (collection) watch(collection.latest, () => {
  if (!props.open && book.value) book.value = updatedBook()
})

function replay() {
  visited.clear()
  viewedLetters.clear()
  completed = false
  emit('replay')
  void collection?.refresh()
}

function move(direction: number) {
  if (!props.open || dialog.value || collecting.value || turning.value) return
  const target = page.value + direction
  if (target < 1 || target > total.value) return
  visit(target)
}

function visit(target: number, nextBook = book.value) {
  observation.value = undefined
  turning.value = true
  turn(target, () => {
    if (page.value === 1) introduction.value = false
    if (page.value === 2) chartReveal.value = false
    book.value = nextBook
    page.value = target
    turning.value = false
    recordPage()
    nextTick(() => navigation.value?.focus({ preventScroll: true }))
  }, nextBook)
}

function read(id: Companion) {
  const index = book.value?.pages.findIndex(item => item.letter.agent === id) ?? -1
  if (index >= 0 && page.value !== index + 3) visit(index + 3)
}

function receive(id: Companion) {
  if (!book.value || !inbox || letters.value.some(item => item.agent === id) || !report.companions.includes(id)) return
  const letter = inbox.sample(id)
  if (!letter.message.trim()) return
  const nextBook = book.value.layout([...letters.value, letter], measure.value!.clientWidth)
  visit(nextBook.pages.findIndex(item => item.letter.agent === id) + 3, nextBook)
}

let size = 0
function resize() {
  const width = measure.value?.clientWidth
  if (!width || !book.value || readingSize(width) === size || turning.value || (owner && writingNow.value)) return
  size = readingSize(width)
  const nextBook = book.value.layout(letters.value, width)
  const target = last.value ? nextBook.titles.length : leaf.value ? locateLeaf(nextBook.pages, leaf.value) : page.value
  book.value = nextBook
  page.value = target
  observation.value = undefined
  reflow(nextBook, target)
}

function inspect(event: PointerEvent) {
  if (page.value !== 2 || !props.open || turning.value) return
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  observation.value = observationAt(report,
    (event.clientX - rect.left) / rect.width * 800,
    (event.clientY - rect.top) / rect.height * 1000)
}

function keys(event: KeyboardEvent) {
  if (dialog.value || collecting.value || !props.open || event.metaKey || event.altKey || event.ctrlKey) return
  if (event.key === 'ArrowRight') move(1)
  else if (event.key === 'ArrowLeft') move(-1)
  else if (event.key === 'Escape' && writingNow.value) skip()
  else if (event.key === ' ' && writingNow.value && event.target === navigation.value) pause()
  else return
  event.preventDefault()
}

let start: Touch | undefined
function swipe(event: TouchEvent) {
  const end = event.changedTouches[0]
  if (!start || !end) return
  const dx = end.clientX - start.clientX
  if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(end.clientY - start.clientY)) move(dx < 0 ? 1 : -1)
  start = undefined
}

async function download(index: number) {
  if (!book.value || exporting.value) return
  exporting.value = true
  failed.value = false
  try {
    await book.value.download(index)
    track('report_download', { ...analytics, page_number: index, result: 'success' })
  }
  catch {
    failed.value = true
    track('report_download_failed', { ...analytics, page_number: index, result: 'failure', error_category: 'export' })
  }
  finally {
    exporting.value = false
  }
}

function closeDialog() {
  printJob?.abort()
  dialog.value = null
  failed.value = false
}

async function downloadAnnual() {
  if (!book.value || exporting.value || turning.value) return
  exporting.value = true
  dialog.value = 'annual'
  exportError.value = ''
  progress.value = 0
  const job = new AbortController()
  printJob = job
  try {
    // A requested annual download needs all saved letters, including deliveries
    // since the last inbox check. Never change the pages under the reader.
    if (collection && received.value.length < report.companions.length && !await collection.refresh()) {
      if (!job.signal.aborted) {
        exportError.value = 'Could not verify all letters. Please retry the download.'
        track('report_download_failed', { ...analytics, result: 'failure', error_category: 'network' })
      }
      return
    }
    job.signal.throwIfAborted()
    const logo = new Image()
    logo.src = '/codetoken-logo.svg'
    await updatedBook()!.downloadAnnual({
      signal: job.signal,
      brand: { name: siteName, website: 'wrapped.codetoken.cloud', logo },
      onProgress: value => progress.value = value,
    })
    track('report_download', { ...analytics, result: 'success' })
    dialog.value = null
  }
  catch (error) {
    if (job.signal.aborted) return
    track('report_download_failed', { ...analytics, result: 'failure', error_category: 'export' })
    if (typeof CompressionStream === 'undefined') {
      exportError.value = 'PNG compression is unavailable. Please update your browser.'
    }
    else if (error instanceof DOMException && ['EncodingError', 'SecurityError'].includes(error.name)) {
      exportError.value = 'A page image could not be loaded or read. Check your connection and retry.'
    }
    else {
      exportError.value = 'Your browser couldn’t finish the PNG. Close other tabs to free memory and retry.'
    }
  }
  finally {
    exporting.value = false
    printJob = undefined
  }
}

let resumeOnClose = false
watch(collecting, (open) => {
  if (open) resumeOnClose = writingNow.value && !paused.value
  if (resumeOnClose && !turning.value && writingNow.value && open !== paused.value) pause()
})
watch(turning, busy => !busy && resize())
if (owner) watch(writingNow, writing => !writing && !turning.value && resize())
watch(finished, value => emit('finish', value))
watch(() => props.open, (open) => {
  if (open) {
    recordPage()
    nextTick(() => navigation.value?.focus({ preventScroll: true }))
  }
  else {
    page.value = 1
    introduction.value = true
    chartReveal.value = true
    collecting.value = false
    observation.value = undefined
    turning.value = false
    closeDialog()
    book.value = updatedBook()
    reset()
  }
})

let observer: ResizeObserver | undefined
let disposed = false
let preparationTimer: ReturnType<typeof setTimeout> | undefined

onMounted(async () => {
  try {
    const width = measure.value!.clientWidth
    size = readingSize(width)
    const prepared = await prepareBook(props.edition, width)
    // Give the single initial read a brief head start on reduced-motion opens.
    // Slow or unavailable letters never hold the report beyond this bound.
    if (collection && collection.loading.value && !disposed) {
      await Promise.race([collection.initial, new Promise<void>((resolve) => {
        preparationTimer = setTimeout(resolve, 1200)
      })])
      clearTimeout(preparationTimer)
    }
    if (disposed) return
    book.value = prepared
    book.value = updatedBook()!
    mount(book.value)
    observer = new ResizeObserver(resize)
    observer.observe(measure.value!)
    window.addEventListener('keydown', keys)
    emit('ready')
    document.addEventListener('visibilitychange', recordPage)
    recordPage()
  }
  catch {
    if (!disposed) emit('error')
  }
})
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(preparationTimer)
  printJob?.abort()
  observer?.disconnect()
  window.removeEventListener('keydown', keys)
  document.removeEventListener('visibilitychange', recordPage)
})
</script>

<template>
  <article
    lang="en"
    class="sheet" :class="{ correspondence: !!leaf }"
    :aria-label="book?.titles[page - 1]"
    @pointerdown="inspect"
    @pointermove="inspect"
    @pointerleave="observation = $event.pointerType === 'touch' ? observation : undefined"
    @touchstart="start = $event.touches.length === 1 ? $event.touches[0] : undefined"
    @touchend="swipe"
    @touchcancel="start = undefined"
  >
    <i ref="measure" class="measure" aria-hidden="true" />
    <canvas ref="sheet" width="1600" height="2000" aria-hidden="true" />
    <canvas
      ref="writing" width="1600" height="2000" aria-hidden="true"
      :class="{ folded: !open, reveal: introduction && open && page === 1, chart: chartReveal && page === 2 }"
    />
    <p v-if="observation" class="observation" aria-hidden="true">
      <b>{{ observation.label }}</b> · {{ formatReportNumber(observation.point.value) }} tokens
      <template v-if="observation.point.share !== null"> · {{ part(observation.point) }}</template>
      <template v-if="observation.partial"> · Partial</template>
    </p>
    <div class="sr-only">
      <h2>{{ book?.titles[page - 1] }}</h2>
      <p v-if="page === 1">
        {{ nickname }}. {{ report.partial ? 'Partial coverage.' : '' }}
        {{ formatReportNumber(report.totalTokens) }} tokens, {{ formatReportNumber(report.activeDays) }} active days,
        {{ formatReportNumber(report.longestStreak) }} days in a row, {{ formatReportNumber(report.sessions) }} sessions.
        <template v-if="report.identity">{{ annualLevelLabel(report.identity) }}. {{ report.identity.comment }}</template>
        <template v-if="report.observedRange">
          Observed {{ report.observedRange[0] }} through {{ report.observedRange[1] }} in {{ report.timeZone }}.
          {{ report.coverageNote?.join(' ') }}
        </template>
      </p>
      <p v-else-if="page === 2">{{ report.habit }} Open token details for counts, coverage and peak values.</p>
      <p v-else-if="leaf" :lang="leaf.letter.language || (/\p{Script=Han}/u.test(leaf.letter.message) ? 'zh-CN' : 'en')">
        {{ report.personal ? leaf.letter.message : leaf.lines.join(' ') }}
        <template v-if="leaf.index + 1 === leaf.count">Signed by {{ companionsById[leaf.letter.agent].name }}, {{ leaf.letter.date }}.</template>
      </p>
      <p v-else-if="last">CodeToken Leaderboard · Coming Soon</p>
    </div>
  </article>
  <Teleport v-if="open && book" to=".report">
    <template v-if="inbox || (collection && !collection.readOnly.value && report.companions.length)">
      <UButton
        class="inbox" variant="ghost" icon="i-lucide-mail-open" :disabled="turning"
        :aria-label="'Collect letters, ' + received.length + ' of ' + report.companions.length + ' received'"
        title="Collect letters" @click="collecting = true"
      >
        <span>Letters &nbsp; {{ received.length }} / {{ report.companions.length }}</span>
      </UButton>
      <LetterCollection
        v-model:open="collecting" :collection="collection" :companions="report.companions" :letters="letters" :year="report.year"
        @receive="receive" @read="read"
      />
    </template>
    <div class="reading-desk" lang="en" :class="{ concluded: finished }">
      <nav
        ref="navigation" class="reading-nav" tabindex="-1"
        aria-label="Annual letter navigation"
      >
        <UButton variant="ghost" class="step" aria-label="Previous page" title="Previous page" :disabled="page === 1" @click="move(-1)">
          <svg viewBox="0 0 34 14" aria-hidden="true"><path d="M32 7H2M10 1Q7 5 2 7Q7 9 10 13" /></svg>
        </UButton>
        <div class="folio" aria-live="polite" aria-atomic="true">
          <span>{{ report.personal && last ? 'End' : folio(page) }}</span><i aria-hidden="true" /><span>{{ folio(book.sheets) }}</span>
          <span class="sr-only">{{ book.titles[page - 1] }}</span>
        </div>
        <UButton variant="ghost" class="step" aria-label="Next page" title="Next page" :disabled="last" @click="move(1)">
          <svg viewBox="0 0 34 14" aria-hidden="true"><path d="M2 7H32M24 1Q27 5 32 7Q27 9 24 13" /></svg>
        </UButton>
        <UButton
          v-if="!finished" variant="ghost" class="utility replay" aria-label="Replay" title="Replay"
          icon="i-lucide-rotate-ccw" @click="replay"
        />
        <template v-if="writingNow">
          <UButton
            variant="ghost" class="utility playback" :icon="paused ? 'i-lucide-play' : 'i-lucide-pause'"
            :aria-label="paused ? 'Resume writing' : 'Pause writing'" @click="pause"
          />
          <UButton variant="ghost" class="skip" aria-label="Skip writing" @click="skip">Skip</UButton>
        </template>
        <UButton
          v-else-if="page === 2" variant="ghost" class="utility details" aria-label="Token details" title="Token details"
          @click="dialog = 'details'"
        >Details</UButton>
        <UButton
          v-else-if="!finished" variant="ghost" class="utility details" aria-label="Download" title="Download"
          icon="i-lucide-download" @click="dialog = 'download'"
        />
      </nav>

      <div v-if="finished" class="closing">
        <div class="choices">
          <template v-if="engagement && !engagement.unavailable">
            <UButton
              variant="ghost" :disabled="engagement.busy" :aria-pressed="engagement.data?.liked ?? false"
              :title="engagement.data?.liked ? 'Unlike' : 'Like'" @click="emit('like')"
            >
              <template #leading>
                <UIcon v-if="!engagement.data?.liked" name="i-lucide-heart" />
                <svg v-else width="1em" height="1em" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="2" fill="currentColor">
                  <!-- Filled variant of the bundled Lucide heart. -->
                  <path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676a.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" />
                </svg>
              </template>
              Like
            </UButton>
            <UButton variant="ghost" icon="i-lucide-share-2" @click="emit('share')">Share</UButton>
          </template>
          <template v-else-if="!report.personal">
            <UButton variant="ghost" icon="i-lucide-heart" disabled title="Unavailable in this preview">Like</UButton>
            <UButton variant="ghost" icon="i-lucide-share" disabled title="Unavailable in this preview">Share</UButton>
          </template>
          <UButton variant="ghost" icon="i-lucide-download" :disabled="exporting || turning" @click="downloadAnnual">Download</UButton>
          <UButton variant="ghost" icon="i-lucide-rotate-ccw" @click="replay">Replay</UButton>
        </div>
        <p v-if="engagement?.unavailable" class="pending" role="status">This report is no longer shared.</p>
        <p v-else-if="engagement" class="pending" role="status">
          <template v-if="engagement.data">Views {{ fullReportNumber(engagement.data.views) }} · Likes {{ fullReportNumber(engagement.data.likes) }}</template>
          {{ engagement.failed ? ' Could not sync. Try again.' : '' }}
        </p>
        <p v-else-if="!report.personal" class="pending">Like and Share are unavailable in this preview.</p>
        <UButton to="/" variant="ghost" class="create" trailing-icon="i-lucide-arrow-up-right">{{ report.personal ? 'Think You Can Beat Me?' : 'Create Your Wrapped' }}</UButton>
      </div>
    </div>
    <UModal
      :open="dialog !== null && dialog !== 'annual'"
      :title="dialog === 'details' ? 'Your Coding Habits' : 'Download a keepsake'"
      :description="dialog === 'details' ? 'Token counts in ' + report.timeZone + '. Each share uses the known tokens in that category.' : report.personal ? 'Save a page as a 1600 × 2000 PNG.' : 'Save a page as a 1600 × 2000 PNG with the preview mark.'"
      :ui="{ overlay: 'print-veil', content: 'print-dialog', title: 'text-inherit font-normal text-2xl', description: 'text-inherit opacity-80', close: 'text-inherit' }"
      @update:open="!$event && closeDialog()"
    >
      <template #body>
        <LetterLedger v-if="dialog === 'details'" :report="report" />
        <div v-else class="exports">
          <UButton
            v-for="(title, index) in book.titles.slice(0, book.sheets)" :key="index" :disabled="exporting" variant="ghost"
            trailing-icon="i-lucide-download" @click="download(index + 1)"
          >
            {{ folio(index + 1) }} · {{ title }}
          </UButton>
          <UiAsyncState :status="failed ? 'error' : 'ready'" title="Export failed. Please try again." />
        </div>
      </template>
    </UModal>
    <UModal
      :open="dialog === 'annual'"
      title="Your annual letter"
      description="One high-resolution PNG, created on this device."
      :ui="{ overlay: 'print-veil', content: 'print-dialog', title: 'text-inherit font-normal text-2xl', description: 'text-inherit opacity-80', close: 'text-inherit' }"
      @update:open="!$event && closeDialog()"
    >
      <template #body>
        <UiAsyncState :status="exportError ? 'error' : 'loading'" title="Preparing PNG">
          <template #loading>
            <p class="mb-3 flex justify-between">
              <span>{{ progress ? 'Creating PNG' : 'Preparing pages' }}</span>
              <span class="tabular-nums">{{ progress }}%</span>
            </p>
            <UProgress :model-value="progress" aria-label="PNG progress" :ui="{ base: 'bg-white/10', indicator: 'bg-[var(--ui-gold)]' }" />
            <UButton variant="link" class="mt-4 px-0 text-inherit" @click="closeDialog">Cancel</UButton>
          </template>
          <template #error>
            <p role="alert">{{ exportError }}</p>
            <UButton variant="outline" color="neutral" :disabled="exporting" class="mt-4" @click="downloadAnnual">Retry</UButton>
          </template>
        </UiAsyncState>
      </template>
    </UModal>
  </Teleport>
</template>

<style scoped src="~/assets/css/letter-reader.css" />
