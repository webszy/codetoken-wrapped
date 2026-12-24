<script setup lang="ts">
import { privacyLink, termsLink } from '~/content/legal/shared'
</script>

<template>
  <nav class="legal-links" aria-label="Legal">
    <NuxtLink v-for="link in [privacyLink, termsLink]" :key="link.to" :to="link.to" no-prefetch>
      {{ link.label }}
    </NuxtLink>
  </nav>
</template>

<style scoped>
.legal-links {
  position: fixed;
  z-index: 13;
  right: max(env(safe-area-inset-right), clamp(12px, 3vw, 20px));
  bottom: var(--bottom-inset, max(env(safe-area-inset-bottom), 16px));
  display: flex;
  gap: 0 1.5rem;
  color: var(--ui-color-neutral-400);
  font-size: .8125rem;
}

.legal-links a {
  display: inline-flex;
  align-items: center;
  min-height: 40px;
}

.legal-links a:hover { color: var(--ui-color-neutral-100); }
.legal-links a:focus-visible { outline-color: var(--ui-color-secondary-300); }

@media (max-width: 767px) {
  .legal-links {
    inset: auto 0 0;
    justify-content: center;
    padding-bottom: env(safe-area-inset-bottom);
    background: color-mix(in srgb, var(--ui-color-neutral-950) 85%, transparent);
    backdrop-filter: blur(16px);
    box-shadow: inset 0 1px color-mix(in srgb, var(--ui-color-neutral-400) 18%, transparent);
    font-size: .75rem;
  }
}
</style>
