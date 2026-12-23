<script setup lang="ts">
import { cardDescription, createReportCard } from '~/utils/report/artwork'
import { createEnvelopeScene } from '~/utils/report/envelope'
import type { LetterEdition } from '~/utils/report/letter-book'

definePageMeta({
  layout: 'wrapped',
  key: route => route.path,
  // The V1 report schema accepts years from 2000 through 2099.
  validate: route => typeof route.params.year === 'string' && /^20\d{2}$/.test(route.params.year),
})

const year = Number(useRoute().params.year)
const preview = import.meta.dev && year === 2026
const { scenario, letter, view } = useRoute().query
const edition = shallowRef<LetterEdition>()
const reader = shallowRef<Component>()
const finished = ref(false)
const { siteName } = useRuntimeConfig().public
const title = `来自 ${year} 的一封信`
const description = `拆开来信，查看 ${siteName} 的 ${year} 年 Codex 年度回顾示例。`
const filename = `${siteName.replaceAll(' ', '-')}-${year}-Demo.png`
useSeoMeta({ description, ogDescription: description, twitterDescription: description, themeColor: '#050a15' })
useHead({ htmlAttrs: { lang: 'zh-CN' } })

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

function toggleSound() {
  soundOn.value = !soundOn.value
  scene?.setSound(soundOn.value)
}

function openLetter() {
  if (phase.value !== 'closed' || status.value !== 'ready') return
  phase.value = 'opening'
  scene?.play()
}

function reset() {
  notice.value = ''
  phase.value = 'closed'
  scene?.reset()
  nextTick(() => root.value?.querySelector<HTMLElement>('.open')?.focus({ preventScroll: true }))
}

onMounted(async () => {
  // Home links send only their origin. Reloads can retain that referrer.
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  const fromHome = navigation?.type === 'navigate' && document.referrer === location.origin + '/'
  showRain.value = fromHome && !matchMedia('(prefers-reduced-motion: reduce)').matches
  arrival.value = showRain.value ? 'home' : 'direct'
  try {
    scene = createEnvelopeScene(root.value!, () => {
      phase.value = 'open'
      if (!edition.value) nextTick(() => root.value?.querySelector<HTMLElement>('.repeat')?.focus({ preventScroll: true }))
    })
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
  scene?.dispose()
  scene = undefined
  if (cardUrl.value) URL.revokeObjectURL(cardUrl.value)
})
</script>

<template>
  <main ref="root" class="report" :data-arrival="arrival" :class="{ proof: preview, reading: preview && phase === 'open', finished }">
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
      aria-label="音效"
      :title="soundOn ? '关闭音效' : '开启音效'"
      :aria-pressed="soundOn"
      @click="toggleSound"
    >
      <svg width="26" height="22" viewBox="0 0 26 24" stroke="currentColor" stroke-linecap="round" fill="none" stroke-width="1.6" aria-hidden="true">
        <path d="M2 10v4m5-8v12m5-16v20m5-15v10m5-8v6" />
        <path v-if="!soundOn" d="m1 2 23 20" stroke-width="2.4" />
      </svg>
    </UButton>

    <MarketingHero class="intro" eyebrow="CODEX ✦ YEAR IN REVIEW" :title="title">
      <template #title>来自 <i>{{ year }}</i> 的一封信</template>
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
          :is="reader" v-if="edition" :edition="edition" :open="phase === 'open'"
          @ready="status = 'ready'" @error="status = 'error'" @replay="reset" @finish="finished = $event"
        />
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

      <UiAsyncState v-if="phase === 'closed'" :status="status" title="来信加载失败">
        <template #loading>
          <span class="hint">正在准备来信…</span>
        </template>
        <template #error>
          <div class="hint" role="alert">
            来信加载失败
            <UButton class="retry" color="neutral" variant="outline" :href="`/report/${year}`" external>重试</UButton>
          </div>
        </template>
        <UButton class="open" variant="ghost" aria-label="拆开年度来信" @click="openLetter">
          <span class="halo" aria-hidden="true" />
          <span class="hint"><span />轻触火漆，拆开来信<span /></span>
        </UButton>
      </UiAsyncState>
    </div>

    <div v-if="phase === 'open' && !edition" class="actions">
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
    <span class="notice" role="status">{{ notice }}</span>
  </main>
</template>

<style scoped src="~/assets/css/report.css" />
