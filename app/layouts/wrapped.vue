<script setup lang="ts">
import { resolveReportYear } from '~/constants/featured-report'
import { reportYear } from '~/constants/prompt'

const { siteName, siteUrl } = useRuntimeConfig().public
const route = useRoute()
const showAccount = computed(() => route.path === '/')
const development = import.meta.dev
const { open, isOpen } = useLoginModal()
const pageTitle = computed(() => `${siteName} · ${resolveReportYear(route.params.year) ?? reportYear} AI Coding Wrapped`)
const canonicalUrl = computed(() => new URL(route.path, siteUrl).href)

// Both report links open a separate tab. Never hold up the browser's navigation.
function fadeHome(event: MouseEvent) {
  if (!showAccount.value || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  const link = (event.target as Element).closest('a')
  if (!link || link.origin !== location.origin || !/^\/(report|r)\//.test(link.pathname)) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const root = event.currentTarget as HTMLElement
  for (const part of root.querySelectorAll('.aster-content, .creator-dock, .aster-rain, .wrapped-account')) {
    const opacity = part.classList.contains('aster-rain') ? .5 : 0
    // Restore the source tab automatically, including when a popup is blocked.
    part.animate([{ opacity: 1 }, { opacity, offset: .625 }, { opacity: 1 }], { duration: 640, easing: 'ease-in-out' })
  }
}

useSeoMeta({
  title: pageTitle, author: 'CodeToken',
  ogTitle: pageTitle, ogSiteName: siteName, ogUrl: canonicalUrl,
  twitterCard: 'summary', twitterTitle: pageTitle,
})
useHead(() => ({
  titleTemplate: '%s',
  link: [
    { rel: 'canonical', href: canonicalUrl.value },
    { rel: 'icon', type: 'image/svg+xml', href: '/codetoken-logo.svg' },
    { rel: 'preload', href: '/aster/unbounded-latin.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' },
  ],
}))
</script>

<template>
  <div class="wrapped" :class="{ 'with-account': showAccount, 'signing-in': showAccount && isOpen }" @click="fadeHome">
    <NuxtLink class="aster-brand antialiased text-white" to="/">{{ siteName }}</NuxtLink>
    <div v-if="showAccount" class="wrapped-account">
      <UButton v-if="development" color="neutral" variant="ghost" class="wrapped-sign-in" label="Sign in" @click="open()" />
      <LazyAuthWrappedAccount v-else />
    </div>
    <slot />
  </div>
</template>

<style src="~/assets/css/wrapped-sign-in.css"></style>

<style scoped>
@font-face {
  font-family: Unbounded;
  font-style: normal;
  font-weight: 200 900;
  font-display: swap;
  src: url(/aster/unbounded-cyrillic-ext.woff2) format("woff2");
  unicode-range: U+460-52F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F;
}

@font-face {
  font-family: Unbounded;
  font-style: normal;
  font-weight: 200 900;
  font-display: swap;
  src: url(/aster/unbounded-cyrillic.woff2) format("woff2");
  unicode-range: U+301, U+400-45F, U+490-491, U+4B0-4B1, U+2116;
}

@font-face {
  font-family: Unbounded;
  font-style: normal;
  font-weight: 200 900;
  font-display: swap;
  src: url(/aster/unbounded-vietnamese.woff2) format("woff2");
  unicode-range: U+102-103, U+110-111, U+128-129, U+168-169, U+1A0-1A1, U+1AF-1B0, U+300-301, U+303-304, U+308-309, U+323, U+329, U+1EA0-1EF9, U+20AB;
}

@font-face {
  font-family: Unbounded;
  font-style: normal;
  font-weight: 200 900;
  font-display: swap;
  src: url(/aster/unbounded-latin-ext.woff2) format("woff2");
  unicode-range: U+100-2BA, U+2BD-2C5, U+2C7-2CC, U+2CE-2D7, U+2DD-2FF, U+304, U+308, U+329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}

@font-face {
  font-family: Unbounded;
  font-style: normal;
  font-weight: 200 900;
  font-display: swap;
  src: url(/aster/unbounded-latin.woff2) format("woff2");
  unicode-range: U+??, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@font-face {
  font-family: Unbounded Fallback;
  src: local(Arial);
  ascent-override: 73.93%;
  descent-override: 18.2%;
  line-gap-override: 0.0%;
  size-adjust: 134.59%;
}

.wrapped {
  --font-unbounded: "Unbounded", "Unbounded Fallback";
  --brand-top: min(40px, 6vh);
  --ui-midnight: #030814;
  --ui-navy: #0a1629;
  --ui-code-sky:
    radial-gradient(ellipse 36% 70% at 14% 22%, #253e8a38, transparent),
    radial-gradient(ellipse 38% 66% at 88% 42%, #30245c66, transparent),
    radial-gradient(ellipse 58% 38% at 44% 105%, #35246647, transparent),
    radial-gradient(ellipse at 49% 47%, #142641, var(--ui-navy) 45%, var(--ui-midnight) 85%);
  background: var(--ui-midnight);
  position: relative;
}

.aster-brand {
  position: absolute;
  z-index: 11;
  top: var(--brand-top);
  inset-inline: 0;
  width: fit-content;
  margin-inline: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-unbounded), system-ui, sans-serif;
  text-transform: none;
  letter-spacing: -.03em;
  font-size: 16px;
  font-weight: 500;
}

.aster-brand::before {
  content: "";
  width: clamp(16px, 5vh, 24px);
  aspect-ratio: 1;
  background: url(/codetoken-logo.svg) center / contain no-repeat;
}
.signing-in :deep(:is(.aster-content, .creator-dock, .aster-brand, .wrapped-account)) {
  opacity: 0;
  pointer-events: none;
}

.wrapped-account {
  position: absolute;
  z-index: 12;
  top: calc(var(--brand-top) + 12px);
  translate: 0 -50%;
  right: clamp(12px, 4vw, 48px);
  display: flex;
  font-family: var(--font-unbounded), system-ui, sans-serif;
}

.wrapped-account :deep(.account-pill) {
  height: 44px;
  border-radius: var(--radius-full, 9999px);
  border: 1px solid rgb(255 255 255 / 28%);
  background: color-mix(in srgb, var(--ui-midnight) 58%, transparent);
  backdrop-filter: blur(20px) saturate(140%);
  color: white;
  font-size: .75rem;
  font-weight: 500;
  outline-color: var(--ui-color-secondary-200);
  transition: border-color 180ms ease, box-shadow 180ms ease;
}

.wrapped-account :deep(.account-pill:not(:has(:disabled)):is(:hover, :focus-within)) {
  border-color: rgb(255 255 255 / 56%);
  box-shadow: 0 0 16px color-mix(in srgb, var(--ui-color-secondary-400) 26%, transparent);
}

@media (max-height: 540px) {
  /* Match the Agent bar's 16px line, 6px frame and responsive label padding. */
  .wrapped-account :deep(.account-pill) {
    height: clamp(26px, 5vh + 10px, 34px);
  }
}

@media (max-width: 520px) {
  .with-account .aster-brand {
    margin-inline: clamp(12px, 4vw, 20px) auto;
    font-size: clamp(11px, 3.4vw, 16px);
    min-height: 24px;
  }
}

@media (max-width: 680px) {
  .with-account:has(.report-controls) .aster-brand {
    margin-inline: clamp(12px, 4vw, 24px) auto;
    min-height: 24px;
    font-size: clamp(10px, 6vw - 12px, 16px);
    gap: 6px;
  }

  .with-account:has(.report-controls) .aster-brand::before {
    width: clamp(16px, 5vw, 24px);
    flex-shrink: 0;
  }
}

@media (max-width: 350px) {
  .with-account:has(.report-controls) .aster-brand {
    width: min-content;
    line-height: 1.2;
  }
}
</style>
