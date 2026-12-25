<script setup lang="ts">
import { track } from '~/utils/analytics/events'
import { letterNames } from '~/constants/letter-prompt'
import { useReportEngagement } from '~/composables/useReportEngagement'
import { useReportLetters } from '~/composables/useReportLetters'
import { reportPreview } from '~/utils/report/preview'
import { isShareId } from '../../../shared/wrapped/sharing'
import { useAuth, useUser } from '@clerk/nuxt/composables'
import { featuredReport, isPersonalReport, isWrappedReportRoute, resolveReportYear } from '~/constants/featured-report'
import { openLetterHint, useEnvelopeTask } from '~/composables/useEnvelopeTask'
import { reportProfile, usePersonalReport } from '~/composables/usePersonalReport'
import { cardDescription, createReportCard } from '~/utils/report/artwork'
import { createEnvelopeScene } from '~/utils/report/envelope'
import type { LetterEdition } from '~/utils/report/letter-book'

definePageMeta({
  layout: 'wrapped',
  key: route => isPersonalReport(route.query) ? route.fullPath.split('#')[0]! : route.path,
  validate: route => isWrappedReportRoute(route.params.year, route.query),
})

const route = useRoute()
const year = resolveReportYear(route.params.year)!
// Even an empty or malformed personal link must never enter the demo branch.
const shareId = isShareId(route.params.year) ? route.params.year : undefined
const personal = !shareId && isPersonalReport(route.query)
const saved = Object.hasOwn(route.query, 'version')
const rawVersion = route.query.version
const version = typeof rawVersion === 'string' && /^[1-9]\d*$/.test(rawVersion) ? Number(rawVersion) : NaN
const taskId = computed(() => year === 2026 && (!saved || Number.isSafeInteger(version))
  && typeof route.query.task === 'string' ? route.query.task : '')
const { scenario, letter, view } = route.query
const preview = !personal && import.meta.dev && route.params.year === String(year) && (scenario !== undefined || letter !== undefined)
const official = !shareId && !personal && !preview ? featuredReport : null
const target = shareId ?? official?.slug
const engagement = target ? useReportEngagement(target) : undefined
const edition = shallowRef<LetterEdition>()
const reader = shallowRef<Component>()
const finished = ref(false)
const { siteName } = useRuntimeConfig().public
const title = `A Letter from ${year}`
const description = shareId ? 'Open a shared annual coding report.' : personal ? 'Check the status of your annual letter.' : `Open a letter from ${year} to see the Codex year in review from ${siteName}.`
const filename = `${siteName.replaceAll(' ', '-')}-${year}-Demo.png`
useSeoMeta({ description, ogDescription: description, twitterDescription: description, themeColor: '#050a15' })
if (personal || shareId) useSeoMeta({ robots: 'noindex, nofollow', referrer: 'no-referrer' })
useHead({ htmlAttrs: { lang: 'en' } })

const root = useTemplateRef('root')
const cover = useTemplateRef('cover')
const glove = useTemplateRef('glove')
const status = ref<'loading' | 'error' | 'ready'>('loading')
const phase = ref<'closed' | 'opening' | 'open'>('closed')
const arrival = ref<'pending' | 'home' | 'direct'>('pending')
const showRain = ref(false)
const soundOn = ref(true)
const cardUrl = ref('')
const notice = ref('')
let scene: ReturnType<typeof createEnvelopeScene> | undefined

const visible = ref(false)
const auth = personal && import.meta.client && !import.meta.dev ? useAuth() : undefined
const profile = personal && import.meta.client && !import.meta.dev ? useUser() : undefined
const session = computed(() => {
  // Dev has no Clerk plugin. A local owner API response is still mandatory.
  if (import.meta.dev) return 'local'
  if (!auth?.isLoaded.value || !profile?.isLoaded.value) return undefined
  if (auth.isSignedIn.value && profile.user.value?.id !== auth.userId.value) return undefined
  return auth.isSignedIn.value && auth.sessionId.value ? auth.sessionId.value : null
})
const task = personal ? useEnvelopeTask(taskId, session, visible, () => {
  if (phase.value !== 'closed') reset()
  notice.value = ''
}, saved ? version : undefined, auth?.userId) : undefined
const locked = computed(() => !!task && task.state.value !== 'ready')

const body = task ? usePersonalReport(task.confirmed, task.recheck) : undefined
const paper = ref<'loading' | 'error' | 'ready'>('loading')
const paperStatus = computed(() => body?.failed.value ? 'error' : paper.value)
const reading = computed(() => phase.value === 'open' && (preview || !!official || !!shareId || (personal && paperStatus.value === 'ready')))

async function preparePersonal() {
  const report = body?.report.value
  paper.value = 'loading'
  edition.value = undefined
  finished.value = false
  if (!report) return
  try {
    const component = await import('~/components/report/LetterReader.vue')
    const key = task?.confirmed.value
    if (!scene || !task || !key || report !== body?.report.value) return
    reader.value = component.default
    edition.value = {
      report, ...reportProfile(profile?.user.value), letters: [],
      owner: collecting => useReportLetters({ key, visible, readOnly: task.readOnly, recheck: task.recheck }, report, collecting),
    }
  }
  catch {
    if (report === body?.report.value) paper.value = 'error'
  }
}

if (body) watch(body.report, preparePersonal, { flush: 'sync' })

function retryPaper() {
  if (body?.report.value) void preparePersonal()
  else void body?.load()
}

function readerStatus(value: 'ready' | 'error') {
  if (personal) paper.value = value
  else status.value = value
  if (value === 'ready') engagement?.ready()
}

function syncVisibility() {
  visible.value = !document.hidden
}

function suspend() {
  visible.value = false
}

function toggleSound() {
  soundOn.value = !soundOn.value
  scene?.setSound(soundOn.value)
}

function play() {
  if (!scene || phase.value !== 'closed' || status.value !== 'ready' || locked.value) return
  notice.value = ''
  phase.value = 'opening'
  scene.play()
}

function openLetter() {
  if (!task) return play()
  if (locked.value) {
    notice.value = 'This letter is still sealed.'
    return
  }
  void task.tryOpen(play)
}

watch(locked, () => { notice.value = '' })

function reset() {
  notice.value = ''
  phase.value = 'closed'
  task?.replay()
  scene?.reset()
  nextTick(() => root.value?.querySelector<HTMLElement>('.open')?.focus({ preventScroll: true }))
}

// Only the public projection enters this page's hydration data. Re-entering
// the route always rechecks visibility, including back/forward cache restores.
type SharedEdition = Pick<LetterEdition, 'report' | 'letters'>
let shared: SharedEdition | undefined
let unavailable = 0
function restore(event: PageTransitionEvent) {
  if (event.persisted) location.reload()
}
if (shareId) {
  const request = useRequestFetch()
  const key = 'shared:' + shareId
  const { data } = await useAsyncData(key, async () => {
    try {
      const result = await request<{ success: boolean, data: SharedEdition }>('/api/reports/public/' + shareId, {
        cache: 'no-store', credentials: 'omit', redirect: 'error', retry: 0,
      })
      return { status: 200, edition: result.success ? result.data : null }
    }
    catch (error) {
      return { status: (error as { statusCode?: number }).statusCode, edition: null }
    }
  }, { deep: false, getCachedData: (id, app) => app.isHydrating ? app.payload.data[id] : undefined })
  shared = data.value?.edition ?? undefined
  if (!shared) {
    unavailable = data.value?.status === 404 ? 404 : data.value?.status === 429 ? 429 : 503
    if (import.meta.server) setResponseStatus(unavailable)
  }
  onBeforeUnmount(() => {
    window.removeEventListener('pageshow', restore)
    clearNuxtData(key)
  })
}

// Build the head from the same authorized edition as the reader, during SSR.
const demo = official ? (await official.load()).officialDemo : undefined
const metrics = shared?.report ?? demo?.report
if (target && metrics) {
  const { title, description, url, image } = await reportPreview(target, metrics, demo?.nickname)
  useSeoMeta({
    title, description, ogType: 'website', ogSiteName: siteName, ogTitle: title, ogDescription: description, ogUrl: url,
    ogImage: image, ogImageWidth: 1200, ogImageHeight: 630, ogImageType: 'image/png', ogImageAlt: description,
    twitterCard: 'summary_large_image', twitterTitle: title, twitterDescription: description, twitterImage: image,
  })
  useHead({ link: [{ rel: 'canonical', href: url }] })
}

onMounted(async () => {
  if (shareId) window.addEventListener('pageshow', restore)
  if (unavailable) return
  // Home links send only their origin. Reloads can retain that referrer.
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  const fromHome = navigation?.type === 'navigate' && document.referrer === location.origin + '/'
  showRain.value = fromHome && !matchMedia('(prefers-reduced-motion: reduce)').matches
  arrival.value = showRain.value ? 'home' : 'direct'
  try {
    scene = createEnvelopeScene(root.value!, () => {
      phase.value = 'open'
      track('envelope_open', { entry_point: 'envelope' })
      if (!edition.value) nextTick(() => root.value?.querySelector<HTMLElement>('.repeat')?.focus({ preventScroll: true }))
    })
    if (task) {
      document.addEventListener('visibilitychange', syncVisibility)
      window.addEventListener('pageshow', syncVisibility)
      window.addEventListener('pagehide', suspend)
      syncVisibility()
      await Promise.all([cover.value?.decode(), glove.value?.decode()])
      if (scene) status.value = 'ready'
      return
    }
    // Keep the synthetic edition out of both production builds and the public demo.
    if (import.meta.dev && preview) {
      const [{ previewLetter }, component] = await Promise.all([
        import('~/utils/report/letter-preview'),
        import('~/components/report/LetterReader.vue'),
        cover.value?.decode(),
        glove.value?.decode(),
      ])
      if (!scene) return
      edition.value = previewLetter(scenario ?? letter, view !== 'guest')
      reader.value = component.default
      return
    }
    if (shared) {
      const [component] = await Promise.all([
        import('~/components/report/LetterReader.vue'), cover.value?.decode(), glove.value?.decode(),
      ])
      if (!scene) return
      edition.value = {
        report: shared.report, letters: shared.letters,
        nickname: letterNames[shared.report.companions[0]!], avatarUrl: '',
      }
      reader.value = component.default
      return
    }
    if (demo) {
      const [component] = await Promise.all([
        import('~/components/report/LetterReader.vue'),
        cover.value?.decode(),
        glove.value?.decode(),
      ])
      if (!scene) return
      edition.value = demo
      reader.value = component.default
      return
    }
    const [card] = await Promise.all([
      createReportCard(year, siteName),
      cover.value?.decode(),
      glove.value?.decode(),
    ])
    if (!scene) return
    cardUrl.value = URL.createObjectURL(card)
    status.value = 'ready'
  }
  catch {
    status.value = 'error'
  }
})

onBeforeUnmount(() => {
  if (task) {
    document.removeEventListener('visibilitychange', syncVisibility)
    window.removeEventListener('pageshow', syncVisibility)
    window.removeEventListener('pagehide', suspend)
    suspend()
  }
  scene?.dispose()
  scene = undefined
  if (cardUrl.value) URL.revokeObjectURL(cardUrl.value)
})
</script>

<template>
  <main v-if="unavailable" class="grid min-h-dvh place-items-center px-6">
    <UiAsyncState
      status="empty" :title="unavailable === 404 ? 'Report unavailable' : 'Could not load this report'"
      :description="unavailable === 404 ? 'This link is private or no longer available.' : 'Please try again later.'"
    >
      <template #actions><UButton to="/" variant="soft">Back to CodeToken Wrapped</UButton></template>
    </UiAsyncState>
  </main>
  <main v-else ref="root" class="report" :data-arrival="arrival" :class="{ proof: preview || personal || !!official || !!shareId, reading, finished }">
    <svg width="0" height="0" aria-hidden="true" class="absolute">
      <defs>
        <clipPath id="envelope-flap" clipPathUnits="objectBoundingBox">
          <path transform="scale(.000621118 .00102354)" d="M0 0H1610V139L1586 145 987 520 C997 558 974 570 951 609 C941 627 950 648 911 670 C883 692 858 689 833 715 Q778 755 725 709 C697 685 663 708 643 666 C618 642 624 605 624 571 Q625 554 604 516 L24 144 0 141Z" />
        </clipPath>
        <clipPath id="envelope-mouth" clipPathUnits="objectBoundingBox">
          <path transform="scale(.000621118 .00102354)" d="M0 130L590 504 Q803 640 1020 504L1610 130V977H0Z" />
        </clipPath>
        <clipPath id="envelope-bottom" clipPathUnits="objectBoundingBox">
          <path transform="scale(.000621118 .00102354)" d="M0 129L607 513C609 548 625 565 618 611Q616 693 716 707Q784 770 854 711Q954 667 953 613Q1001 555 991 516L1610 129V977H0Z" />
        </clipPath>
        <clipPath id="envelope-wax" clipPathUnits="objectBoundingBox">
          <path transform="scale(.000621118 .00102354)" d="M604 508C604 470 619 446 645 432C668 417 656 380 701 372C734 366 743 336 780 339C821 342 827 366 872 369C956 375 921 435 968 475C996 500 996 549 971 576C953 596 970 630 931 651C907 665 918 705 870 710C829 713 830 732 786 734C744 735 733 696 693 690C654 684 652 656 633 635C608 609 635 571 615 544Q604 528 604 508Z" />
        </clipPath>
      </defs>
    </svg>
    <canvas aria-hidden="true" class="sky" />
    <div
      v-if="showRain" aria-hidden="true" class="code-sky"
      @animationend.self="showRain = false" @animationcancel.self="showRain = false"
    >
      <CyberpunkCodeRain transient />
    </div>
    <UButton
      class="audio"
      variant="ghost"
      aria-label="Sound effects"
      :title="soundOn ? 'Mute sound effects' : 'Unmute sound effects'"
      :aria-pressed="soundOn"
      @click="toggleSound"
    >
      <svg width="26" height="22" viewBox="0 0 26 24" stroke="currentColor" stroke-linecap="round" fill="none" stroke-width="1.6" aria-hidden="true">
        <path d="M2 10v4m5-8v12m5-16v20m5-15v10m5-8v6" />
        <path v-if="!soundOn" d="m1 2 23 20" stroke-width="2.4" />
      </svg>
    </UButton>

    <MarketingHero class="intro" :eyebrow="personal || shareId ? 'AI CODING ✦ YEAR IN REVIEW' : 'CODEX ✦ YEAR IN REVIEW'" :title="title">
      <template #title>A Letter from <i>{{ year }}</i></template>
    </MarketingHero>
    <div class="stage">
      <div class="rear" aria-hidden="true">
        <div class="lining" />
      </div>
      <div class="lid" aria-hidden="true">
        <div class="hinge">
          <img ref="cover" class="outer" src="/report/envelope.webp" alt="" fetchpriority="high" draggable="false">
          <div class="inner"><span>✦</span></div>
        </div>
      </div>
      <div class="letter" :aria-hidden="phase !== 'open'">
        <component
          :is="reader" v-if="edition" :edition="edition" :open="reading"
          :engagement="engagement?.state" @like="engagement?.like()" @share="engagement?.share()"
          @ready="readerStatus('ready')" @error="readerStatus('error')" @replay="reset" @finish="finished = $event"
        />
        <div v-if="personal && phase === 'open' && !reading" class="relative grid h-full place-items-center text-center">
          <UiAsyncState :status="paperStatus" title="年度报告加载失败">
            <template #loading>正在准备年度报告…</template>
            <template #error>
              <div role="alert">
                年度报告加载失败
                <UButton color="neutral" variant="outline" :disabled="locked" @click="retryPaper">重试</UButton>
              </div>
            </template>
          </UiAsyncState>
        </div>
        <img v-else-if="cardUrl" :src="cardUrl" :alt="cardDescription(year)" draggable="false">
        <div class="shine" />
      </div>
      <div class="pouch" aria-hidden="true">
        <div class="seal" />
        <div class="stock" />
        <img class="face" src="/report/envelope.webp" alt="" draggable="false">
      </div>
      <div class="hand" aria-hidden="true">
        <div class="sleeve" />
        <img ref="glove" src="/report/hand.webp" alt="" draggable="false">
      </div>
      <div class="flash" aria-hidden="true" />

      <UiAsyncState v-if="phase === 'closed'" :status="status" title="Couldn’t load the letter">
        <template #loading>
          <span class="hint">Preparing your letter…</span>
        </template>
        <template #error>
          <div class="hint" role="alert">
            Couldn’t load the letter
            <UButton class="retry" color="neutral" variant="outline" :href="personal ? route.fullPath : route.path" external>Retry</UButton>
          </div>
        </template>
        <UButton
          class="open" variant="ghost" :aria-label="locked ? task?.hint.value : openLetterHint"
          :aria-disabled="locked || undefined" @click="openLetter"
        >
          <span v-if="locked" class="hint" role="status">{{ task?.hint.value }}</span>
          <template v-else>
            <span class="halo" aria-hidden="true" />
            <span class="hint"><span />{{ openLetterHint }}<span /></span>
          </template>
        </UButton>
      </UiAsyncState>
    </div>

    <div v-if="personal && phase === 'open' && !reading" class="actions">
      <UButton class="repeat" variant="ghost" to="/">返回首页</UButton>
    </div>
    <div v-else-if="phase === 'open' && !edition" class="actions">
      <UButton class="repeat" variant="ghost" icon="i-lucide-rotate-ccw" @click="reset">
        再拆一次
      </UButton>
      <UButton
        class="save"
        variant="ghost"
        icon="i-lucide-download"
        :href="cardUrl"
        external
        :download="filename"
        @click="notice = '若未开始下载，可长按或右键保存卡片'"
      >
        保存卡片
      </UButton>
    </div>
    <span class="notice" :class="{ reconnecting: task?.reconnecting.value }" role="status">
      {{ task?.reconnecting.value ? 'Connection interrupted. Reconnecting…' : notice }}
    </span>
  </main>
</template>

<style scoped src="~/assets/css/report.css" />
