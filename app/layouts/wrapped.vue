<script setup lang="ts">
import { reportYear } from '~/constants/prompt'

const { siteName, siteUrl } = useRuntimeConfig().public
const route = useRoute()
const pageTitle = computed(() => `${siteName} · ${route.params.year ?? reportYear} AI Coding Wrapped`)
const canonicalUrl = computed(() => new URL(route.path, siteUrl).href)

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
  <div class="wrapped">
    <NuxtLink class="aster-brand antialiased text-white" to="/">{{ siteName }}</NuxtLink>
    <slot />
  </div>
</template>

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
</style>
