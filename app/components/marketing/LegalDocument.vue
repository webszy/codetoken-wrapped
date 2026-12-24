<script setup lang="ts">
import { legalEmail, legalOrigin, type LegalDocument } from '~/content/legal/shared'

const props = defineProps<{ document: LegalDocument }>()
const { siteName } = useRuntimeConfig().public
const home = { label: 'Back to Home', to: '/' }
const footerLinks = [home, legalEmail]
const title = `${props.document.title} | ${siteName}`
const canonical = legalOrigin + props.document.path
const image = `${legalOrigin}/wrapped-og.png`
const updated = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })
  .format(new Date(props.document.updated))

useHead({
  titleTemplate: '%s',
  link: [
    { rel: 'canonical', href: canonical },
    { rel: 'icon', type: 'image/svg+xml', href: '/codetoken-logo.svg' },
    { rel: 'preload', href: '/aster/unbounded-latin.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' },
  ],
})
useSeoMeta({
  title,
  description: props.document.description,
  ogType: 'website',
  ogTitle: title,
  ogDescription: props.document.description,
  ogUrl: canonical,
  ogSiteName: siteName,
  ogImage: image,
  ogImageAlt: siteName,
  twitterCard: 'summary_large_image',
  twitterTitle: title,
  twitterDescription: props.document.description,
  twitterImage: image,
  twitterImageAlt: siteName,
})

const expanded = ref(false)
const main = useTemplateRef('main')
const active = ref(props.document.sections[0]?.id)
let frame = 0
let sections: HTMLElement[] = []

function updateSection() {
  frame = 0
  const threshold = Math.max(128, window.innerHeight * 0.24)
  const visible = sections.findLast(section => section.getBoundingClientRect().top <= threshold)
  const root = document.documentElement
  const atEnd = root.scrollHeight - window.innerHeight - window.scrollY < 2
  const target = sections.find(section => `#${section.id}` === location.hash)
  const targetTop = target?.getBoundingClientRect().top ?? -1
  // The browser clamps jumps to short sections near the end of the document.
  active.value = atEnd
    ? (targetTop >= 0 && targetTop < window.innerHeight ? target : sections.at(-1))?.id
    : (visible ?? sections[0])?.id
}

function scheduleSectionUpdate() {
  if (!frame) frame = requestAnimationFrame(updateSection)
}

async function selectSection(event: MouseEvent, id: string) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  expanded.value = false
  await nextTick()
  const section = document.getElementById(id)
  section?.focus({ preventScroll: true })
  if (location.hash === `#${id}`) section?.scrollIntoView()
}

onMounted(() => {
  sections = Array.from(main.value?.querySelectorAll<HTMLElement>('.legal-section h2') ?? [])
  scheduleSectionUpdate()
  window.addEventListener('scroll', scheduleSectionUpdate, { passive: true })
  window.addEventListener('resize', scheduleSectionUpdate)
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', scheduleSectionUpdate)
  window.removeEventListener('resize', scheduleSectionUpdate)
  cancelAnimationFrame(frame)
})
</script>

<template>
  <div class="legal-page dark">
    <a href="#legal-main" class="legal-skip sr-only focus:not-sr-only">Skip to legal text</a>
    <MarketingSiteHeader :title="siteName" :links="[home]" class="legal-header" />
    <main id="legal-main" ref="main" class="ds-container legal-main" tabindex="-1">
      <header class="legal-intro">
        <h1>{{ document.title }}</h1>
        <p class="legal-date">Last updated <time :datetime="document.updated">{{ updated }}</time></p>
        <p class="legal-lead">{{ document.introduction }}</p>
      </header>

      <div class="legal-grid">
        <nav class="legal-toc" aria-label="Table of Contents">
          <p class="legal-toc-label">Table of Contents</p>
          <button
            type="button"
            class="legal-toc-toggle"
            aria-controls="legal-toc-links"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
          >
            Table of Contents
            <UIcon name="i-lucide-chevron-down" aria-hidden="true" class="size-4" :class="{ 'rotate-180': expanded }" />
          </button>
          <ol id="legal-toc-links" class="legal-toc-links" :class="{ 'is-expanded': expanded }">
            <li v-for="section in document.sections" :key="section.id">
              <NuxtLink
                :to="{ hash: `#${section.id}` }"
                :aria-current="active === section.id ? 'location' : 'false'"
                no-prefetch
                @click="selectSection($event, section.id)"
              >
                {{ section.title }}
              </NuxtLink>
            </li>
          </ol>
        </nav>

        <article class="legal-article" :aria-label="document.title">
          <section v-if="document.promises" class="privacy-promise" aria-labelledby="privacy-promise">
            <h2 id="privacy-promise">Our Privacy Promise</h2>
            <ul>
              <li v-for="promise in document.promises" :key="promise">
                <UIcon name="i-lucide-check" class="mt-1.5 size-4 shrink-0" aria-hidden="true" />
                <span>{{ promise }}</span>
              </li>
            </ul>
          </section>
          <section
            v-for="section in document.sections"
            :key="section.id"
            class="legal-section"
            :aria-labelledby="section.id"
          >
            <h2 :id="section.id" tabindex="-1">{{ section.title }}</h2>
            <template v-for="(block, index) in section.blocks" :key="index">
              <p v-if="typeof block === 'string'">{{ block }}</p>
              <h3 v-else-if="'heading' in block">{{ block.heading }}</h3>
              <ul v-else-if="'items' in block" class="legal-list">
                <li v-for="item in block.items" :key="item">{{ item }}</li>
              </ul>
              <p v-else>
                <template v-for="(segment, part) in block.text" :key="part">
                  <template v-if="typeof segment === 'string'">{{ segment }}</template>
                  <NuxtLink v-else :to="segment.to" :external="segment.external" no-prefetch>{{ segment.label }}</NuxtLink>
                </template>
              </p>
            </template>
          </section>
        </article>
      </div>
    </main>
    <MarketingSiteFooter :title="siteName" :links="footerLinks" class="legal-footer" nav-label="Contact" />
    <MarketingLegalLinks class="legal-shortcuts" />
  </div>
</template>

<style scoped>
@font-face {
  font-family: Unbounded;
  font-weight: 200 900;
  font-display: swap;
  src: url(/aster/unbounded-latin.woff2) format('woff2');
}

.legal-page {
  --ui-container: 72rem;
  --legal-background: var(--ui-color-neutral-950);
  --legal-accent: var(--ui-color-secondary-300);
  --legal-header-height: 4rem;
  --legal-anchor-offset: calc(var(--legal-header-height) + 1.5rem);
  min-height: 100vh;
  background: radial-gradient(ellipse 54rem 29rem at 76% 0%, color-mix(in srgb, var(--ui-color-secondary-700) 19%, transparent), transparent), var(--legal-background);
  color: var(--ui-text);
}

.legal-header {
  position: sticky;
  top: 0;
  z-index: 10;
  background: var(--legal-background);
}

.legal-header :deep(.ds-container) {
  min-height: calc(var(--legal-header-height) - 1px);
  padding-block: 0;
  gap: .5rem;
}

.legal-header :deep(a) {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}

.legal-header :deep(.ds-container > a) {
  gap: .5rem;
  font: 500 clamp(.73rem, 2.25vw, .95rem) Unbounded, system-ui, sans-serif;
  letter-spacing: -.035em;
}

.legal-header :deep(.ds-container > a::before) {
  content: '';
  width: 1.375rem;
  aspect-ratio: 1;
  background: url(/codetoken-logo.svg) center / contain no-repeat;
}

.legal-header :deep(nav) { font-size: .875rem; }

.legal-skip:focus {
  position: fixed;
  z-index: 11;
  inset: .5rem auto auto .5rem;
  padding: .75rem;
  border-radius: var(--ui-radius);
  background: var(--legal-background);
  color: var(--legal-accent);
}

.legal-page :is(a, button):focus-visible { outline: 2px solid var(--legal-accent); outline-offset: 2px; }
.legal-header :deep(a:focus-visible), .legal-footer :deep(a:focus-visible) { outline-color: var(--legal-accent); }

.legal-main {
  padding-block: clamp(3rem, 7vw, 5.75rem) clamp(4rem, 7vw, 6.5rem);
  scroll-margin-top: var(--legal-header-height);
}

.legal-intro {
  padding-bottom: clamp(1.75rem, 4vw, 2.75rem);
  border-bottom: 1px solid var(--ui-border);
  margin-bottom: clamp(1.75rem, 4vw, 2.75rem);
}

.legal-intro h1 {
  color: var(--ui-text-highlighted);
  font: 550 clamp(1.875rem, 5vw, 3.375rem) / 1.16 Unbounded, system-ui, sans-serif;
  letter-spacing: -.06em;
  text-wrap: balance;
}

.legal-date {
  margin-top: 1.125rem;
  color: var(--legal-accent);
  font: .875rem / 1.55 ui-monospace, monospace;
}

.legal-lead {
  max-width: 44rem;
  margin-top: .875rem;
  color: var(--ui-text-toned);
  font-size: 1.0625rem;
  line-height: 1.7;
}

.legal-grid {
  display: grid;
  grid-template-columns: 14rem minmax(0, 49rem);
  align-items: start;
  gap: clamp(2rem, 5vw, 4.5rem);
}

.legal-toc {
  position: sticky;
  top: var(--legal-anchor-offset);
}

.legal-toc-label {
  color: var(--ui-text-highlighted);
  margin: 0 0 .75rem .75rem;
  font-size: .875rem;
  font-weight: 650;
}

.legal-toc-toggle { display: none; }

.legal-toc-links {
  max-height: calc(100dvh - var(--legal-anchor-offset) - 3.5rem);
  overflow-y: auto;
  scrollbar-width: thin;
  padding: .1875rem;
}

.legal-toc-links a {
  display: flex;
  align-items: center;
  min-height: 2rem;
  padding: .375rem .625rem;
  border-left: 2px solid transparent;
  color: var(--ui-text-toned);
  font-size: .875rem;
  line-height: 1.35;
}

.legal-toc-links a:hover { color: var(--ui-text-highlighted); }
.legal-toc-links a[aria-current='location'] {
  border-color: var(--legal-accent);
  background: color-mix(in srgb, var(--legal-accent) 9%, transparent);
  color: var(--legal-accent);
}

.legal-article {
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 1.0625rem;
  line-height: 1.78;
}

.legal-article h2 {
  color: var(--ui-text-highlighted);
  font-size: clamp(1.375rem, 2.5vw, 1.75rem);
  font-weight: 650;
  line-height: 1.28;
  letter-spacing: -.025em;
  text-wrap: pretty;
}

.legal-article h3 {
  margin-top: 1.5rem;
  color: var(--ui-text-highlighted);
  font-size: 1.0625rem;
  font-weight: 650;
}

.legal-section h2 { scroll-margin-top: var(--legal-anchor-offset); }
.legal-section + .legal-section {
  margin-top: clamp(2.25rem, 4vw, 3.75rem);
  padding-top: clamp(2.25rem, 4vw, 3.25rem);
  border-top: 1px solid var(--ui-border);
}

.legal-section p, .legal-list { margin-top: .875rem; }
.legal-section a { color: var(--legal-accent); text-decoration: underline; text-underline-offset: .15em; }
.legal-section a:hover { color: var(--ui-text-highlighted); }
.legal-list { list-style: disc; padding-inline-start: 1.4rem; }
.legal-list li + li { margin-top: .4rem; }

.privacy-promise {
  margin-bottom: clamp(2.75rem, 6vw, 4rem);
  padding: clamp(1.125rem, 3vw, 1.75rem);
  border: 1px solid color-mix(in srgb, var(--legal-accent) 25%, transparent);
  border-radius: var(--radius-xl);
  background: color-mix(in srgb, var(--legal-accent) 6%, var(--legal-background));
}

.privacy-promise ul { display: grid; gap: .43rem; margin-top: 1rem; }
.privacy-promise li { display: flex; align-items: start; gap: .625rem; }
.privacy-promise li > :first-child { color: var(--legal-accent); }

@media (min-width: 768px) {
  .legal-shortcuts {
    padding-inline: .75rem;
    border-radius: var(--ui-radius);
    background: color-mix(in srgb, var(--legal-background) 94%, transparent);
  }
}

@media (max-width: 767px) {
  .legal-footer { padding-bottom: calc(40px + env(safe-area-inset-bottom)); }
}

.legal-footer :deep(.ds-container) { justify-content: start; }
.legal-footer :deep(nav) { gap: .25rem 1rem; }
.legal-footer :deep(a) { display: inline-flex; align-items: center; min-height: 44px; overflow-wrap: anywhere; }

@media (prefers-reduced-motion: no-preference) {
  :global(html:has(.legal-page)) { scroll-behavior: smooth; }
}

@media (width < 56rem) {
  .legal-footer :deep(.ds-container) { flex-direction: column; align-items: start; gap: 0; }
  .legal-footer :deep(nav) { flex-direction: column; align-items: start; }
  .legal-grid { grid-template-columns: minmax(0, 1fr); gap: 2rem; }
  .legal-toc {
    position: static;
    border: 1px solid var(--ui-border);
    border-radius: var(--radius-lg);
  }
  .legal-toc-label { display: none; }
  .legal-toc-toggle {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    min-height: 48px;
    padding-inline: .875rem;
    color: var(--ui-text-highlighted);
    font-weight: 600;
  }
  .legal-toc-links { display: none; max-height: none; margin: 0 .5rem .5rem; }
  .legal-toc-links.is-expanded { display: block; }
  .legal-toc-links a { min-height: 44px; }
  .legal-article { font-size: 1rem; }
}
</style>
