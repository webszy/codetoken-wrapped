<script setup lang="ts">
import { track } from '~/utils/analytics/events'
import CreatorProjectDock from '~/components/CreatorProjectDock.vue'
import { featuredReportUrl } from '~/constants/featured-report'
import { createWrappedPrompt, reportYear } from '~/constants/prompt'
import { products, type Product } from '../../shared/wrapped/products.ts'

definePageMeta({
  layout: 'wrapped',
  middleware(to, from) {
    to.meta.returningFromReport = /^\/(report|r)\//.test(from.path)
  },
})

const config = useRuntimeConfig()
const returning = useRoute().meta.returningFromReport
const brand = config.public.siteName
const headline = 'Your Year in AI Coding.'
const words = headline.split(' ')
const description = `Turn your AI coding journey into a personal ${reportYear} Wrapped worth sharing.`
const { open: openLogin } = useLoginModal()
const promptOwner = useState<string | null | undefined>('wrapped-prompt-owner')
const showSignIn = computed(() => import.meta.dev || promptOwner.value === null)

// Nuxt prerenders on localhost. Keep the public Skill URL in the static HTML.
const origin = import.meta.prerender ? config.public.siteUrl : useRequestURL().origin
const selectedAgent = ref<Product | undefined>('codex')
const wrappedPrompt = computed(() => selectedAgent.value ? createWrappedPrompt(origin, selectedAgent.value) : 'Choose an agent to generate your 2026 Wrapped.')
const agentOptions = products.map(value => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))

useSeoMeta({ description, ogDescription: description, twitterDescription: description })

const section = useTemplateRef('section')
const title = useTemplateRef('title')

let tiltFrame = 0
let introFrame = 0
let targetX = 0
let targetY = 0
let currentX = 0
let currentY = 0

function tilt() {
  if (!title.value) return
  currentX += (targetX - currentX) * 0.05
  currentY += (targetY - currentY) * 0.05
  const settled = Math.abs(targetX - currentX) + Math.abs(targetY - currentY) < 0.0001
  if (settled) {
    currentX = targetX
    currentY = targetY
  }
  title.value.style.transform = `rotateX(${currentX}deg) rotateY(${currentY}deg)`
  tiltFrame = settled ? 0 : requestAnimationFrame(tilt)
}

function trackPointer(event: MouseEvent) {
  if (!section.value) return
  const box = section.value.getBoundingClientRect()
  targetX = ((event.clientY - box.top) / box.height - 0.5) * 8
  targetY = -((event.clientX - box.left) / box.width - 0.5) * 10
  if (!tiltFrame) tiltFrame = requestAnimationFrame(tilt)
}

function resetPointer() {
  targetX = targetY = 0
  if (!tiltFrame) tiltFrame = requestAnimationFrame(tilt)
}

function playIntro(root: HTMLElement) {
  const letters = root.querySelectorAll<HTMLElement>('[data-letter]')
  const reveals = root.querySelectorAll<HTMLElement>('[data-reveal]')
  const start = performance.now()
  const duration = Math.max(2100 + (letters.length - 1) * 55, 1150 + (reveals.length - 1) * 120)
  const progress = (t: number) => Math.min(1, Math.max(0, t))

  // Aster uses quadratic ease-out for the cubes and quartic ease-out for the copy.
  function frame(now: number) {
    const elapsed = now - start
    letters.forEach((letter, i) => {
      const t = progress((elapsed - i * 55) / 2100)
      letter.style.transform = `rotateX(${-270 * (1 - (1 - t) ** 2)}deg)`
    })
    reveals.forEach((element, i) => {
      const t = progress((elapsed - 150 - i * 120) / 1000)
      const remaining = (1 - t) ** 4
      element.style.opacity = String(1 - remaining)
      element.style.transform = `translate(0, ${24 * remaining}px)`
      element.style.filter = `blur(${8 * remaining}px)`
    })
    if (elapsed < duration) introFrame = requestAnimationFrame(frame)
    else title.value?.classList.add('is-ready')
  }
  frame(start)
}

onMounted(() => {
  const root = section.value
  if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (returning) title.value?.classList.add('is-ready')
  else playIntro(root)
  root.addEventListener('mousemove', trackPointer)
  root.addEventListener('mouseleave', resetPointer)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(introFrame)
  cancelAnimationFrame(tiltFrame)
  section.value?.removeEventListener('mousemove', trackPointer)
  section.value?.removeEventListener('mouseleave', resetPointer)
})
</script>

<template>
  <main class="wrapped-home">
    <section ref="section" class="aster-section antialiased" :class="{ returning }" :aria-label="brand">
      <div class="aster-bg-gradient" aria-hidden="true" />
      <CyberpunkCodeRain class="aster-rain" :agent="selectedAgent" />
      <div class="aster-grain" aria-hidden="true" />

      <MarketingHero class="aster-content" :title="headline">
        <template #title>
          <span class="sr-only">{{ headline }}</span>
          <span ref="title" class="aster-title" aria-hidden="true">
            <span v-for="(word, i) in words" :key="i" class="word">
              <span class="nowrap" :data-word="word">
                <span v-for="(letter, j) in word" :key="j" class="cube" data-letter>
                  <span class="cube-sizer">{{ letter }}</span>
                  <span class="cube-face cube-top">{{ letter }}</span>
                  <span class="cube-face cube-back">{{ letter }}</span>
                  <span class="cube-face cube-bottom">{{ letter }}</span>
                </span>
              </span>
              <span v-if="i < words.length - 1" class="word-space" data-letter>&nbsp;</span>
            </span>
          </span>
        </template>

        <p class="aster-summary" data-reveal>
          {{ description }}
          <UButton
            v-if="showSignIn"
            variant="link"
            color="secondary"
            class="summary-sign-in gap-0.5 p-0 text-secondary-300 hover:text-secondary-100 focus-visible:outline-secondary-300"
            trailing-icon="i-lucide-arrow-up-right"
            :ui="{ trailingIcon: 'size-[1em]' }"
            aria-haspopup="dialog"
            @click="openLogin()"
          >
            <span class="underline decoration-1 decoration-secondary-300/60 underline-offset-4">Sign in</span>
          </UButton>
        </p>
        <div class="prompt-actions">
          <URadioGroup
            v-model="selectedAgent"
            :items="agentOptions"
            orientation="horizontal"
            indicator="hidden"
            aria-label="Choose which agent history to include"
            class="agent-selector"
            data-reveal
            :ui="{
              fieldset: 'gap-0.5',
              item: 'grow rounded-full text-white/75 hover:text-white has-data-[state=checked]:bg-white has-data-[state=checked]:text-black has-[:focus-visible]:outline-2 outline-offset-2 outline-white',
              label: 'cursor-pointer text-inherit whitespace-nowrap',
            }"
            @update:model-value="agent => track('select_agent', { agent, report_year: reportYear, entry_point: 'homepage' })"
          />
          <PromptBar v-model:agent="selectedAgent" :prompt="wrappedPrompt" />
          <a
            :href="featuredReportUrl"
            target="_blank"
            rel="noopener"
            referrerpolicy="origin"
            class="featured-report"
            data-reveal
            @click="track('official_demo_click', { report_year: reportYear, entry_point: 'homepage' })"
          >
            <UIcon name="i-lucide-sparkles" class="size-[18px] shrink-0 text-secondary-300" aria-hidden="true" />
            View @WalterAIBuilder's {{ reportYear }} Wrapped
            <UIcon name="i-lucide-arrow-up-right" class="report-arrow size-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </MarketingHero>
      <CreatorProjectDock />
    </section>
    <MarketingLegalLinks />
  </main>
</template>

<style scoped>
.wrapped-home {
  --bottom-inset: max(env(safe-area-inset-bottom), clamp(12px, 6vh - 22px, 32px));
}

/* Keep long prompts and short viewports scrollable without a visible page scrollbar. */
:global(html:has(.wrapped-home)) {
  scrollbar-width: none;
}

@media (max-width: 767px) {
  .wrapped-home {
    /* Leave an 8px gap above the fixed 40px legal bar. */
    --bottom-inset: calc(48px + env(safe-area-inset-bottom));
    --footer-offset: var(--bottom-inset);
  }

  /* On phones the dock sits above both the prompt and the legal bar. */
  .wrapped-home:has([data-cookie-prompt]) .aster-section {
    --bottom-inset: calc(var(--footer-offset) + 120px);
  }
  .wrapped-home:has([data-cookie-prompt]) .prompt-actions { padding-top: 16px; }
  .wrapped-home:has([data-cookie-prompt]) .featured-report { margin-top: 14px; }
}

@media (768px <= width < 1180px) {
  /* Keep the dock beside the legal links, with the prompt on its own row. */
  .wrapped-home:has([data-cookie-prompt]) .aster-content::after {
    min-height: calc(176px + var(--bottom-inset));
  }
  .wrapped-home [data-cookie-prompt] { position: absolute; }
}

.aster-section {
  color: #fff;
  perspective: 1400px;
  width: 100%;
  min-height: 100vh;
  min-height: 100dvh;
  font-family: var(--font-unbounded), system-ui, sans-serif;
  background: var(--ui-midnight);
  position: relative;
  overflow: hidden;
}

.aster-bg-gradient {
  z-index: 0;
  pointer-events: none;
  background: var(--ui-code-sky);
  position: absolute;
  inset: 0;
}

.aster-rain {
  z-index: 1;
}

.aster-grain {
  z-index: 3;
  pointer-events: none;
  mix-blend-mode: overlay;
  opacity: .07;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.6'/></svg>");
  background-size: 200px 200px;
  position: absolute;
  inset: 0;
}

.aster-content {
  max-width: none;
  min-height: inherit;
  z-index: 10;
  flex-direction: column;
  align-items: center;
  padding: 0 clamp(12px, 4vw, 24px);
  display: flex;
  position: relative;
}

/* Equal space above and below the hero, with room for the brand on short screens. */
.aster-content::before,
.aster-content::after {
  content: "";
  flex: 1 0 0;
  min-height: 8px;
}

.aster-content::before {
  min-height: calc(var(--brand-top) + 32px);
}

.aster-content::after {
  min-height: var(--dock-space, 8px);
}

/* Reserve the dock's row whenever it sits over the bottom of the hero. */
@media (width >= 768px) and (height > 500px),
       (width <= 520px) and (height >= 568px), (height >= 660px) {
  .aster-content {
    --dock-space: calc(56px + var(--bottom-inset));
  }
}

.prompt-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding-top: clamp(18px, 8svh - 28px, 40px);
}

.prompt-actions :deep(.prompt-wrapper) {
  margin-top: 16px;
}

.featured-report {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: .5rem;
  margin-top: clamp(1rem, 6svh - 1rem, 2.5rem);
  min-height: 44px;
  padding: .625rem clamp(.75rem, 3vw, 1.25rem);
  border: 1px solid color-mix(in srgb, var(--ui-color-secondary-300) 30%, transparent);
  border-radius: var(--radius-full, 9999px);
  background: color-mix(in srgb, var(--ui-color-secondary-500) 12%, transparent);
  backdrop-filter: blur(12px);
  color: var(--ui-color-secondary-100);
  font-size: clamp(.625rem, 2.8vw, .8125rem);
  font-weight: 500;
  text-align: center;
  text-wrap: balance;
}

.featured-report:is(:hover, :focus-visible) {
  border-color: var(--ui-color-secondary-300);
  background: color-mix(in srgb, var(--ui-color-secondary-500) 24%, transparent);
  outline-color: currentColor;
}

@media (prefers-reduced-motion: no-preference) {
  .featured-report {
    transition: background-color .2s, border-color .2s;
  }

  .report-arrow {
    transition: transform .2s;
  }

  .featured-report:is(:hover, :focus-visible) .report-arrow {
    transform: translate(2px, -2px);
  }
}

.agent-selector {
  padding: 4px;
  border-radius: 9999px;
  border: 1px solid rgb(255 255 255 / 18%);
  background: linear-gradient(#12162480, #06080eb8);
  backdrop-filter: blur(16px) saturate(140%);
  box-shadow: inset 0 1px #ffffff30, 0 8px 24px #0003;
}

.agent-selector :deep([data-slot="label"]) {
  padding: 8px 16px;
  font-size: 12px;
  line-height: 18px;
}

@media (max-width: 767px) {
  .agent-selector :deep([data-slot="label"]) {
    padding-inline: clamp(5px, 4vw - 7px, 16px);
    font-size: clamp(10px, 3vw, 12px);
  }
}

.aster-title {
  font-family: var(--font-unbounded), system-ui, sans-serif;
  text-transform: uppercase;
  text-align: center;
  letter-spacing: 0;
  word-spacing: .05em;
  perspective: 800px;
  max-width: calc(100vw - 48px);
  transform-style: preserve-3d;
  transform-origin: 50%;
  will-change: transform;
  margin: 0;
  font-size: clamp(1.3rem, 8.5vw, 70px);
  font-weight: 500;
  line-height: 1.3;
  transform: rotateX(0deg) rotateY(0deg);
}

@media (min-width: 768px) {
  .aster-title {
    font-size: min(5.5vw, 70px);
    white-space: nowrap;
    line-height: .95;
  }
}

.aster-title .word {
  transform-style: preserve-3d;
  padding-block: .18em;
  display: inline-block;
}

.aster-title .nowrap {
  position: relative;
  white-space: nowrap;
  transform-style: preserve-3d;
  display: inline-block;
}

.aster-title .word-space {
  white-space: pre;
  transform-style: preserve-3d;
  will-change: transform, filter, opacity;
  display: inline-block;
}

.aster-title .cube {
  transform-style: preserve-3d;
  vertical-align: baseline;
  will-change: transform;
  display: inline-block;
  position: relative;
}

.aster-title .cube-sizer {
  visibility: hidden;
  display: inline-block;
}

.aster-title .cube-face {
  backface-visibility: hidden;
  justify-content: center;
  align-items: center;
  width: 100%;
  height: 100%;
  display: flex;
  position: absolute;
  top: 0;
  left: 0;
}

.aster-title .cube-top {
  transform: rotateX(90deg) translateZ(.5em);
}

.aster-title .cube-back {
  transform: rotateX(180deg) translateZ(.5em);
}

.aster-title .cube-bottom {
  transform: rotateX(-90deg) translateZ(.5em);
}

.aster-summary {
  font-family: var(--font-unbounded), system-ui, sans-serif;
  letter-spacing: .01em;
  text-align: center;
  color: #ffffffc9;
  text-shadow: 0 1px 5px #040611, 0 0 12px #040611;
  max-width: 28rem;
  margin: clamp(12px, 4svh - 8px, 28px) 0 0;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.7;
}

.summary-sign-in {
  font: inherit;
  text-shadow: none;
  white-space: nowrap;
}

@media (max-width: 390px) {
  .aster-summary:has(.summary-sign-in) {
    text-wrap: balance;
  }
}

@media (max-height: 620px), (max-width: 767px) and (max-height: 660px) {
  .prompt-actions :deep(.prompt-wrapper) {
    margin-top: 12px;
  }

  .prompt-actions {
    padding-top: 14px;
  }

  .aster-summary {
    margin-top: 10px;
    font-size: 12px;
  }

  .featured-report {
    margin-top: 12px;
  }
}

@media (max-width: 767px) and (max-height: 740px) {
  .aster-title {
    font-size: min(8.5vw, clamp(22px, 12dvh - 46px, 52px));
    line-height: 1.1;
  }

  .aster-section :deep(.prompt-privacy) {
    font-size: .75rem;
  }
}

@media (width <= 520px) and (568px <= height <= 620px) {
  .wrapped-home {
    --bottom-inset: calc(44px + env(safe-area-inset-bottom));
  }

  .aster-content { --dock-space: calc(38px + var(--bottom-inset)); }
  .aster-section :deep(.dock-pill) { height: 32px; }
  .featured-report { margin-top: 8px; }
}

@media (max-height: 540px) {
  .agent-selector {
    padding: 2px;
  }

  .agent-selector :deep([data-slot="label"]) {
    padding-block: clamp(2px, 2.5vh - 6px, 6px);
    line-height: 16px;
  }

  .aster-title {
    font-size: clamp(1.3rem, 5.4vw, 48px);
    line-height: .95;
  }
}

.aster-content :deep(h1) {
  display: contents;
}

.aster-title [data-letter] {
  transform: rotateX(-270deg);
}

.aster-content :deep([data-reveal]) {
  transform: translate(0, 0);
  filter: blur(0);
}

@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .returning {
    animation: restore-home 280ms ease-out;
  }
  .aster-section:not(.returning) .aster-title [data-letter] {
    transform: rotateX(0deg);
  }
  .aster-section:not(.returning) .aster-content :deep([data-reveal]) {
    opacity: 0;
  }

  .aster-title.is-ready {
    --glitch-cycle: 5s;
    animation: title-split var(--glitch-cycle) step-end .2s infinite;
  }

  /* Keep the slices on the same depth plane as the settled cube faces. */
  .aster-title.is-ready .nowrap::before,
  .aster-title.is-ready .nowrap::after {
    --shift: .1em;
    content: attr(data-word);
    position: absolute;
    inset: 0;
    pointer-events: none;
    font-kerning: none;
    opacity: 0;
    text-shadow: -.05em 0 #22d3ee, .05em 0 #a855f7;
    animation: title-slice var(--glitch-cycle) step-end .2s infinite;
  }

  .aster-title.is-ready .nowrap::after {
    --shift: -.13em;
    animation-delay: .35s;
  }
}

@keyframes restore-home {
  from { opacity: 0; }
}

@keyframes title-split {
  0%, 15% { text-shadow: -.045em 0 #22d3ee, .045em 0 #a855f7; }
  5%, 20% { text-shadow: .025em 0 #22d3ee, -.025em 0 #a855f7; }
  10%, 24%, 100% { text-shadow: none; }
}

@keyframes title-slice {
  0%, 17% {
    opacity: 1;
    clip-path: inset(27% -.1em 61%);
    transform: translate3d(var(--shift), 0, .5em);
  }
  4%, 21% {
    clip-path: inset(62% -.1em 30%);
    transform: translate3d(calc(-1 * var(--shift)), 0, .5em);
  }
  8%, 24%, 100% { opacity: 0; }
  13% {
    opacity: 1;
    clip-path: inset(45% -.1em 49%);
    transform: translate3d(var(--shift), 0, .5em);
  }
}
</style>
