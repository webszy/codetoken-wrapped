<script setup lang="ts">
import CreatorProjectDock from '~/components/CreatorProjectDock.vue'
import { featuredReportUrl } from '~/constants/featured-report'
import { createWrappedPrompt, reportYear } from '~/constants/prompt'
import { rainAgents, type RainAgent } from '~/constants/rain-content'

definePageMeta({ layout: 'wrapped' })

const config = useRuntimeConfig()
const brand = config.public.siteName
const headline = 'Your Year in AI Coding.'
const words = headline.split(' ')
const description = `Turn your AI coding journey into a personal ${reportYear} Wrapped worth sharing.`
// Nuxt prerenders on localhost. Keep the public Skill URL in the static HTML.
const origin = import.meta.prerender ? config.public.siteUrl : useRequestURL().origin
const selectedAgent = ref<RainAgent>('all')
const wrappedPrompt = computed(() => createWrappedPrompt(origin, selectedAgent.value))
const agentOptions = rainAgents.map(value => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))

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
  playIntro(root)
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
  <main>
    <section ref="section" class="aster-section antialiased" :aria-label="brand">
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

        <p class="aster-summary" data-reveal>{{ description }}</p>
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
          />
          <PromptBar :prompt="wrappedPrompt" />
          <a
            :href="featuredReportUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="featured-report"
            data-reveal
          >
            <svg class="report-chart size-[18px] shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="4" y="14" width="2.5" height="8" rx="1.25" />
              <rect x="11" y="8" width="2.5" height="14" rx="1.25" />
              <rect x="18" y="2" width="2.5" height="20" rx="1.25" />
            </svg>
            View CodeToken's {{ reportYear }} Wrapped
            <UIcon name="i-lucide-arrow-up-right" class="size-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </MarketingHero>
      <CreatorProjectDock />
    </section>
  </main>
</template>

<style scoped>
.aster-section {
  color: #fff;
  perspective: 1400px;
  width: 100%;
  min-height: 100vh;
  min-height: 100dvh;
  font-family: var(--font-unbounded), system-ui, sans-serif;
  background: #040611;
  position: relative;
  overflow: hidden;
}

.aster-bg-gradient {
  z-index: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse 32% 76% at 9% 18%, #2536c743, transparent),
    radial-gradient(ellipse 28% 63% at 92% 42%, #7723dc40, transparent),
    radial-gradient(ellipse 48% 36% at 30% 109%, #6123b942, transparent),
    radial-gradient(ellipse 48% 48% at 80% 108%, #243ecc40, transparent),
    #080812;
  position: absolute;
  inset: 0;
}

.aster-rain {
  z-index: 1;
  pointer-events: none;
  width: 100%;
  height: 100%;
  position: absolute;
  inset: 0;
  mask-image: radial-gradient(ellipse 57% 55% at 50% min(43%, 380px),
    #0001 20%, #0002 47%, #0006 69%, #000 94%);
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
  padding: 0 24px;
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
  min-height: calc(var(--dock-space, 8px) + var(--report-space, 0px));
}

/* Reserve the dock's row whenever it sits over the bottom of the hero. */
@media (width >= 768px) and (height > 500px),
       (width <= 520px) and (height >= 568px), (height >= 660px) {
  .aster-content {
    --dock-space: calc(56px + max(env(safe-area-inset-bottom), clamp(12px, 6vh - 22px, 32px)));
  }
}

.prompt-actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding-top: clamp(16px, 12svh - 64px, 40px);
}

.prompt-actions :deep(.prompt-wrapper) {
  margin-top: 16px;
}

.featured-report {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  /* Use the space below the hint without changing the centered group's height. */
  margin-block: 24px -48px;
  font-size: clamp(11px, 3.5vw, 14px);
  text-align: center;
  text-wrap: balance;
  color: var(--ui-color-secondary-200);
  text-shadow: 0 1px 5px #040611;
}

.featured-report:is(:hover, :focus-visible) {
  color: white;
  outline-color: currentColor;
}

@media (prefers-reduced-motion: no-preference) {
  .report-chart rect {
    transform-box: fill-box;
    transform-origin: bottom;
    animation: report-bar 2.4s ease-in-out infinite both;
  }

  .report-chart rect:nth-child(2) {
    animation-delay: 120ms;
  }

  .report-chart rect:nth-child(3) {
    animation-delay: 240ms;
  }
}

@keyframes report-bar {
  0%, 100% { transform: scaleY(0); }
  36%, 78% { transform: scaleY(1); }
}

/* The optional report link has a negative bottom margin to keep the hero centered. */
.aster-content:has(.featured-report) {
  --report-space: 48px;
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
  max-width: 100%;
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
  margin: 28px 0 0;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.7;
}

@media (max-height: 540px) {
  .prompt-actions :deep(.prompt-wrapper) {
    margin-top: 12px;
  }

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

  .aster-summary {
    margin-top: 16px;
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
  .aster-title [data-letter] {
    transform: rotateX(0deg);
  }
  .aster-content :deep([data-reveal]) {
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
