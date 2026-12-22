<script setup lang="ts">
import { promptPrivacy } from '~/constants/prompt-privacy'

const props = defineProps<{ prompt: string }>()
const content = useTemplateRef('content')
const state = ref<'idle' | 'copying' | 'success' | 'error'>('idle')
const privacyOpen = ref(false)
const sheen = ref(false)
let activeCopy: AbortController | undefined
let resetTimer: ReturnType<typeof setTimeout> | undefined

function moveSheen(event: MouseEvent) {
  const pill = event.currentTarget as HTMLElement
  const box = pill.getBoundingClientRect()
  pill.style.setProperty('--sheen-x', `${event.clientX - box.left}px`)
  pill.style.setProperty('--sheen-y', `${event.clientY - box.top}px`)
  sheen.value = true
}

function resetPrompt() {
  privacyOpen.value = false
  activeCopy?.abort()
  activeCopy = undefined
  clearTimeout(resetTimer)
  state.value = 'idle'
  if (content.value) content.value.scrollTop = 0
}

function scrollToEnd(element: HTMLElement, signal: AbortSignal) {
  const from = element.scrollTop
  const start = performance.now()
  return new Promise<void>((resolve, reject) => {
    let frame = requestAnimationFrame(step)
    function cancel() {
      cancelAnimationFrame(frame)
      reject(signal.reason)
    }
    function step(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / 480))
      const end = element.scrollHeight - element.clientHeight
      element.scrollTop = from + (end - from) * (1 - Math.cos(Math.PI * progress)) / 2
      if (progress < 1) {
        frame = requestAnimationFrame(step)
        return
      }
      signal.removeEventListener('abort', cancel)
      resolve()
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

// Keep the trigger focusable when the dialog hands focus back during the scrolling animation.
function setPrivacyOpen(open: boolean) {
  privacyOpen.value = open && state.value !== 'copying'
}

function confirmCopy() {
  if (!privacyOpen.value) return
  privacyOpen.value = false
  // Keep the clipboard request in the confirmation gesture, before the modal fades out.
  return copyPrompt()
}

async function copyPrompt() {
  const element = content.value
  if (!element || state.value === 'copying') return
  clearTimeout(resetTimer)
  const copy = new AbortController()
  activeCopy = copy
  state.value = 'copying'

  try {
    const clipboard = navigator.clipboard
    const canDefer = typeof ClipboardItem !== 'undefined' && typeof clipboard?.write === 'function'
    const atEnd = element.scrollHeight - element.clientHeight - element.scrollTop <= 1
    if (canDefer && !atEnd && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Start the clipboard request during the click. WebKit needs that activation.
      // Rejecting the pending data on an Agent change leaves the clipboard untouched.
      const data = scrollToEnd(element, copy.signal).then(() => {
        copy.signal.throwIfAborted()
        return new Blob([props.prompt], { type: 'text/plain' })
      })
      // Handle synchronous clipboard failures and cancellation of the pending data together.
      const write = async () => clipboard.write([new ClipboardItem({ 'text/plain': data })])
      await Promise.all([data, write()])
    } else {
      // Keep writeText in the same gesture on browsers without deferred clipboard items.
      element.scrollTop = element.scrollHeight
      await clipboard.writeText(props.prompt)
    }
    if (copy.signal.aborted) return
    state.value = 'success'
    resetTimer = setTimeout(() => {
      state.value = 'idle'
    }, 2000)
  } catch {
    if (copy.signal.aborted) return
    copy.abort()
    state.value = 'error'
  } finally {
    if (activeCopy === copy) activeCopy = undefined
  }
}

watch(() => props.prompt, resetPrompt, { flush: 'sync' })
onBeforeUnmount(resetPrompt)
</script>

<template>
  <div class="prompt-wrapper">
    <div class="prompt-bar" :data-state="state" data-reveal>
      <div class="prompt-glow" aria-hidden="true" />
      <div
        class="prompt-pill"
        :data-sheen="sheen ? 'on' : 'off'"
        @mousemove="moveSheen"
        @mouseleave="sheen = false"
      >
        <div class="prompt-rim" aria-hidden="true" />
        <div class="prompt-sheen" aria-hidden="true" />
        <div
          id="wrapped-prompt"
          ref="content"
          class="prompt-text"
          role="region"
          aria-label="Full prompt"
          tabindex="0"
        >{{ prompt }}</div>
        <UModal
          :open="privacyOpen"
          scrollable
          description="CodeToken Wrapped collects and analyzes your AI coding history locally on your device. This includes parsing, cleaning, and aggregating usage data."
          :ui="{
            overlay: 'z-50 overscroll-contain bg-neutral-950/60 backdrop-blur-sm motion-reduce:animate-none!',
            content: 'max-w-[30rem] divide-y-0 rounded-3xl bg-neutral-950/85 bg-linear-to-b from-secondary-200/10 to-transparent ring-neutral-50/15 shadow-2xl backdrop-blur-2xl motion-reduce:animate-none!',
            header: 'p-5 pb-0 max-[360px]:p-4 max-[360px]:pb-0 sm:p-7 sm:pb-0',
            title: 'text-neutral-50 font-medium',
            description: 'mt-2 text-sm text-neutral-300 min-[360px]:text-[0.9375rem] min-[360px]:leading-relaxed',
            close: 'top-3 end-3 size-10 justify-center rounded-full text-neutral-400 hover:bg-neutral-50/10 hover:text-neutral-50 focus-visible:outline-secondary-200',
            body: 'space-y-5 p-5 text-sm text-neutral-300 max-[360px]:space-y-4 max-[360px]:p-4 min-[360px]:text-[0.9375rem] min-[360px]:leading-relaxed sm:px-7 sm:py-6',
            footer: 'flex-col-reverse items-stretch gap-2 px-5 pt-0 pb-5 max-[360px]:px-4 max-[360px]:pb-4 min-[440px]:flex-row min-[440px]:gap-3 sm:px-7 sm:pb-7',
          }"
          @update:open="setPrivacyOpen"
        >
          <UButton
            type="button"
            class="copy-button"
            :aria-disabled="state === 'copying'"
            :aria-label="state === 'success' ? 'Copied prompt' : 'Copy prompt'"
            :aria-busy="state === 'copying'"
          >
            <Transition name="copy-icon">
              <UIcon
                :key="state === 'success' ? 'check' : 'copy'"
                :name="state === 'success' ? 'i-lucide-check' : 'i-lucide-copy'"
                class="size-[18px]"
                aria-hidden="true"
              />
            </Transition>
            <span class="copy-label">{{ state === 'success' ? 'Copied' : 'Copy' }}</span>
          </UButton>

          <template #title>
            <span class="privacy-shield" aria-hidden="true">
              <UIcon name="i-lucide-shield-check" class="size-7" />
            </span>
            <span class="privacy-title">Your data stays yours.</span>
          </template>
          <template #body>
            <section>
              <h3 class="font-semibold text-neutral-50">What stays on your device:</h3>
              <ul class="mt-2.5 space-y-2">
                <li v-for="item in promptPrivacy.localItems" :key="item.label" class="flex gap-3">
                  <UIcon :name="item.icon" class="mt-0.5 size-[18px] shrink-0 text-secondary-200" aria-hidden="true" />
                  {{ item.label }}
                </li>
              </ul>
            </section>
            <section class="border-t border-neutral-50/10 pt-5">
              <h3 class="font-semibold text-neutral-50">What gets uploaded:</h3>
              <p v-for="paragraph in promptPrivacy.uploadNotice" :key="paragraph" class="mt-1">
                {{ paragraph }}
              </p>
            </section>
          </template>
          <template #footer="{ close }">
            <UButton
              type="button"
              color="neutral"
              variant="ghost"
              class="min-h-11 justify-center rounded-full px-5 text-neutral-200 hover:bg-neutral-50/10 focus-visible:outline-secondary-200 min-[440px]:flex-1"
              @click="close"
            >
              Cancel
            </UButton>
            <UButton
              type="button"
              color="neutral"
              icon="i-lucide-copy"
              class="min-h-11 grow justify-center rounded-full bg-neutral-50 px-2.5 font-semibold text-neutral-950 hover:bg-secondary-100 active:bg-secondary-200 focus-visible:outline-secondary-200 focus-visible:outline-offset-3 sm:px-4"
              @click="confirmCopy"
            >
              I understand &amp; Copy Prompt
            </UButton>
          </template>
        </UModal>
      </div>
    </div>
    <div class="prompt-hint" data-reveal>
      <span v-if="state !== 'error'">Copy the prompt and paste it into your coding agent.</span>
      <span role="status" aria-atomic="true">
        <span v-if="state === 'success'" class="sr-only">Prompt copied.</span>
        <span v-if="state === 'error'" class="copy-error">Copy failed. Select the prompt above and copy it manually.</span>
      </span>
    </div>
  </div>
</template>

<style scoped>
.prompt-wrapper {
  width: 100%;
  min-width: 0;
  max-width: 50rem;
}

.prompt-bar {
  --copy-width: 6rem;
  --panel-inset: 1.25rem;
  border-radius: var(--radius-3xl, calc(var(--ui-radius) * 6));
  position: relative;
}

.prompt-glow {
  pointer-events: none;
  filter: blur(14px);
  opacity: 0;
  background: radial-gradient(60% 60% at center, #b4c8ff2e, #0000 70%);
  border-radius: inherit;
  transition: opacity .7s;
  position: absolute;
  inset: -6px;
}

.prompt-bar:focus-within .prompt-glow,
.prompt-bar[data-state=success] .prompt-glow {
  opacity: 1;
}

.prompt-pill {
  height: clamp(15rem, 30svh, 17rem);
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  backdrop-filter: blur(16px) saturate(140%);
  background: linear-gradient(#12162480 0%, #06080eb8 100%);
  border: 1px solid #ffffff2e;
  border-radius: inherit;
  padding: var(--panel-inset) .625rem var(--panel-inset) 1.625rem;
  transition: border-color .7s, box-shadow .7s, background .7s;
  position: relative;
  overflow: hidden;
  box-shadow: inset 0 1px #ffffff47, inset 0 -1px #ffffff0d, inset 0 -10px 28px #00000052, 0 1px #ffffff0d, 0 20px 50px #00000080;
}

.prompt-rim {
  pointer-events: none;
  mix-blend-mode: screen;
  background: linear-gradient(#ffffff1a 0%, #fff0 38% 70%, #ffffff08 100%);
  border-radius: inherit;
  position: absolute;
  inset: 0;
}

.prompt-sheen {
  pointer-events: none;
  background: radial-gradient(180px 80px at var(--sheen-x, 50%) var(--sheen-y, 50%), #ffffff1f, transparent 70%);
  opacity: 0;
  transition: opacity .5s;
  position: absolute;
  inset: 0;
}

.prompt-pill[data-sheen=on] .prompt-sheen {
  opacity: 1;
}

.prompt-pill:focus-within {
  background: linear-gradient(#141828a6 0%, #04060cd9 100%);
  border-color: #ffffff52;
  box-shadow: inset 0 1px #ffffff5c, inset 0 -1px #ffffff14, inset 0 -12px 32px #0000006b, 0 0 0 4px #ffffff12, 0 24px 64px #0009;
}

.prompt-bar[data-state=success] .prompt-pill {
  border-color: #ffffff3d;
  box-shadow: inset 0 1px #ffffff52, inset 0 -1px #ffffff0f, inset 0 -10px 28px #0000004d, 0 0 0 4px #a0e6c81a, 0 20px 56px #0000007a;
}

.prompt-text {
  position: relative;
  height: 100%;
  padding-right: calc(var(--copy-width) + 1.75rem);
  padding-bottom: 1rem;
  mask-image: linear-gradient(black calc(100% - 1rem), transparent);
  font: 400 1rem/1.58 var(--font-sans, system-ui, sans-serif);
  text-align: left;
  color: var(--ui-color-neutral-100, white);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-anchor: none;
  scrollbar-width: thin;
  scrollbar-color: rgb(255 255 255 / 32%) transparent;
  cursor: text;
  -webkit-user-select: text;
  user-select: text;
}

.prompt-text::-webkit-scrollbar {
  width: 5px;
}

.prompt-text::-webkit-scrollbar-thumb {
  background: rgb(255 255 255 / 32%);
  border-radius: var(--radius-full, 9999px);
}

@supports selector(::-webkit-scrollbar) {
  .prompt-text {
    scrollbar-width: auto;
    scrollbar-color: auto;
  }
}

.prompt-text:focus-visible {
  outline: 2px solid var(--ui-color-secondary-200);
  outline-offset: 4px;
  border-radius: var(--ui-radius);
}

.copy-button {
  position: absolute;
  top: var(--panel-inset);
  right: calc(var(--panel-inset) + .25rem);
  z-index: 2;
  color: var(--ui-color-neutral-950);
  cursor: pointer;
  background: white;
  border: 0;
  border-radius: var(--radius-full, 9999px);
  justify-content: center;
  align-items: center;
  width: var(--copy-width);
  height: 44px;
  gap: 6px;
  padding: 0;
  font-size: 12px;
  font-weight: 500;
  transition: transform .3s, background-color .3s, box-shadow .3s;
  display: grid;
  grid-template-columns: auto auto;
  box-shadow: 0 4px 14px #ffffff1f, inset 0 1px #fff6;
}

.copy-button > :not(.copy-label) {
  grid-area: 1 / 1;
}

.copy-icon-enter-active,
.copy-icon-leave-active {
  transition: opacity .16s, transform .2s ease;
}

.copy-icon-enter-from,
.copy-icon-leave-to {
  opacity: 0;
  transform: scale(.68) rotate(-12deg);
}

.copy-button[aria-disabled=true] {
  cursor: progress;
  opacity: .85;
}

@media (hover: hover) {
  .copy-button[aria-disabled=false]:hover {
    transform: scale(1.04);
  }
}

.copy-button[aria-disabled=false]:active {
  transform: scale(.97);
}

.copy-button:focus-visible {
  outline: 2px solid white;
  outline-offset: 2px;
}

.privacy-shield {
  display: grid;
  place-items: center;
  width: clamp(2.5rem, 12vw, 3rem);
  aspect-ratio: 1;
  margin-bottom: clamp(.75rem, 4vw, 1rem);
  border-radius: calc(var(--ui-radius) * 4);
  color: var(--ui-color-secondary-200);
  background: color-mix(in srgb, var(--ui-color-secondary-400) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--ui-color-secondary-200) 24%, transparent);
  box-shadow: 0 0 36px color-mix(in srgb, var(--ui-color-secondary-400) 14%, transparent);
}

.privacy-title {
  font: 500 clamp(1rem, 5vw, 1.375rem)/1.3 "Unbounded", "Unbounded Fallback", system-ui, sans-serif;
  letter-spacing: -.035em;
}

.prompt-hint {
  position: relative;
  margin-top: 16px;
  text-align: center;
  text-wrap: balance;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.6;
  letter-spacing: .01em;
  color: rgb(255 255 255 / 78%);
  text-shadow: 0 1px 3px #040611, 0 0 8px #040611;
}

/* Keep the hint legible as bright areas of the video pass behind it. */
.prompt-hint::before {
  content: "";
  position: absolute;
  z-index: -1;
  inset: -12px -16px;
  background: radial-gradient(ellipse, #040611b3 15%, transparent 73%);
  pointer-events: none;
}

.copy-error {
  color: var(--ui-color-error-200, white);
}

@media (max-width: 640px) {
  .prompt-bar {
    --copy-width: 44px;
    --panel-inset: .875rem;
  }

  .prompt-pill {
    height: clamp(11rem, 31svh, 16rem);
    padding-inline: 1.125rem .5rem;
  }

  .prompt-text {
    padding-right: calc(var(--copy-width) + 1.25rem);
    font-size: .9375rem;
  }

  .copy-button {
    grid-template-columns: auto;
  }

  .copy-label {
    display: none;
  }
}

@media (max-height: 540px) {
  .prompt-pill {
    height: clamp(9rem, 35svh, 12rem);
  }

  .prompt-hint {
    margin-top: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .prompt-glow,
  .prompt-pill,
  .prompt-sheen,
  .copy-button,
  .copy-icon-enter-active,
  .copy-icon-leave-active {
    transition: none;
  }

  .copy-button[aria-disabled=false]:is(:hover, :active) {
    transform: none;
  }
}
</style>
