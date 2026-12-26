<script setup lang="ts">
import { privacyLink, termsLink } from '~/content/legal/shared'
import { analyticsConsentKey, privacySignal, saveAnalyticsConsent } from '~/utils/analytics/consent'

const route = useRoute()
const { gaMeasurementId } = useRuntimeConfig().public
const consent = useState<boolean | null>(analyticsConsentKey, () => null)
const open = ref(false)
const blocked = ref(false)
const settings = useTemplateRef('settings')

onMounted(() => {
  blocked.value = privacySignal()
  open.value = route.path === '/' && consent.value === null && !blocked.value
})

function close() {
  open.value = false
  settings.value?.$el.focus({ preventScroll: true })
}

function choose(allowed: boolean) {
  consent.value = allowed
  saveAnalyticsConsent(allowed, gaMeasurementId)
  close()
}

// Another tab may have answered the initial prompt.
watch(consent, () => { open.value = false })
</script>

<template>
  <nav class="legal-links" aria-label="Legal" :data-cookie-prompt="(open && consent === null) || undefined" @keydown.esc="open && close()">
    <NuxtLink v-for="link in [privacyLink, termsLink]" :key="link.to" :to="link.to" no-prefetch>
      {{ link.label }}
    </NuxtLink>
    <UButton
      ref="settings"
      variant="link"
      color="neutral"
      class="cookie-settings"
      aria-label="Cookie settings"
      title="Cookie settings"
      :aria-expanded="open"
      :aria-controls="open ? 'analytics-cookies' : undefined"
      @click="open = !open"
    >
      <UIcon name="i-lucide-cookie" class="settings-icon size-4" aria-hidden="true" />
      <span>Cookie settings</span>
    </UButton>
    <section
      v-if="open"
      id="analytics-cookies"
      aria-labelledby="analytics-heading"
      class="cookie-panel rounded-2xl"
    >
      <div class="cookie-copy" :class="{ initial: consent === null }">
        <UIcon name="i-lucide-cookie" class="size-[18px] text-secondary-300" aria-hidden="true" />
        <h2 id="analytics-heading">
          Analytics cookies
          <span v-if="consent !== null" class="ms-1 text-xs text-secondary-200">{{ consent && !blocked ? 'On' : 'Off' }}</span>
        </h2>
        <p v-if="blocked">Your browser’s privacy settings keep Google Analytics off.</p>
        <p v-else-if="consent === null">Allow Google Analytics cookies to measure visits and clicks?</p>
        <p v-else>Google Analytics measures page visits and clicks. You can change your choice anytime.</p>
        <UButton
          aria-label="Close cookie settings"
          icon="i-lucide-x"
          variant="ghost"
          color="neutral"
          class="col-start-3 row-start-1 -me-2 size-8 justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white"
          @click="close"
        />
      </div>
      <div class="mt-2.5 flex gap-2">
        <UButton
          color="neutral"
          variant="outline"
          class="choice bg-white/5 text-white ring-white/25 hover:bg-white/15"
          @click="choose(false)"
        >
          {{ blocked ? 'Keep analytics off' : 'Decline' }}
        </UButton>
        <UButton
          v-if="!blocked"
          color="neutral"
          class="choice bg-neutral-50 text-neutral-950 hover:bg-secondary-100"
          @click="choose(true)"
        >
          Allow
        </UButton>
      </div>
    </section>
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

.legal-links a, .cookie-settings {
  display: inline-flex;
  align-items: center;
  min-height: 40px;
}

.cookie-settings {
  padding: 0;
  font: inherit;
  color: inherit;
}

.legal-links :is(a, .cookie-settings):hover,
.cookie-settings[aria-expanded=true] { color: var(--ui-color-neutral-100); }
.legal-links :is(a, button):focus-visible { outline: 2px solid var(--ui-color-secondary-300); }

.cookie-panel {
  position: absolute;
  bottom: calc(100% + 8px);
  right: 0;
  width: min(320px, 100vw - 24px);
  max-height: calc(100dvh - 90px - env(safe-area-inset-bottom));
  overflow-y: auto;
  padding: 8px 16px 16px;
  border: 1px solid color-mix(in srgb, var(--ui-color-secondary-200) 28%, transparent);
  background: color-mix(in srgb, var(--ui-midnight, var(--ui-color-neutral-950)) 96%, transparent);
  backdrop-filter: blur(20px) saturate(140%);
  box-shadow: 0 10px 36px color-mix(in srgb, var(--ui-color-neutral-950) 45%, transparent);
  color: var(--ui-color-neutral-50);
  font-size: .8125rem;
}

.cookie-copy {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  column-gap: .5rem;
}

.cookie-panel h2, .choice {
  font-family: Unbounded, system-ui, sans-serif;
  font-weight: 500;
}

.cookie-panel p {
  grid-column: 1 / -1;
  color: var(--ui-color-neutral-300);
  line-height: 1.45;
  text-wrap: balance;
}

.choice {
  flex: 1;
  justify-content: center;
  min-height: 38px;
  border-radius: var(--radius-full, 9999px);
  font-size: .75rem;
}

.cookie-settings .settings-icon { display: none; }

@media (min-width: 768px) and (max-width: 960px) {
  .cookie-settings .settings-icon { display: inline-block; }
  .cookie-settings span:not(.settings-icon) { display: none; }
}

@media (max-width: 960px) {
  .legal-links { gap: clamp(8px, 3.5vw, 16px); font-size: .75rem; }
}

@media (max-width: 1179px) {
  .cookie-panel { padding: 10px 14px 12px; }
  .initial h2 { position: absolute; clip-path: inset(50%); }
  .initial p {
    grid-column: 2;
    grid-row: 1;
    font-size: .75rem;
  }
}

@media (max-width: 767px) {
  .legal-links {
    inset: auto 0 0;
    justify-content: center;
    padding-bottom: env(safe-area-inset-bottom);
    background: color-mix(in srgb, var(--ui-color-neutral-950) 85%, transparent);
    backdrop-filter: blur(16px);
    box-shadow: inset 0 1px color-mix(in srgb, var(--ui-color-neutral-400) 18%, transparent);
    font-size: clamp(.6875rem, 3.35vw, .75rem);
  }
  .cookie-panel { inset-inline: 0; margin-inline: auto; width: min(360px, 100vw - 24px); }
}
</style>
