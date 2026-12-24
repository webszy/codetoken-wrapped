<script setup lang="ts">
import { codeTokenUrl, creatorProjects, creatorXUsername } from '~/constants/creator-projects'

const projects = creatorProjects.filter(project => project.enabled)
const dock = useTemplateRef('dock')
const open = ref(false)

function closeOutside(event: Event) {
  if (!dock.value?.contains(event.target as Node)) open.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  open.value = false
  dock.value?.querySelector('button')?.focus({ preventScroll: true })
}

watch(open, (expanded, _, onCleanup) => {
  if (!expanded) return
  document.addEventListener('click', closeOutside, true)
  document.addEventListener('focusin', closeOutside)
  document.addEventListener('keydown', onKeydown)
  onCleanup(() => {
    document.removeEventListener('click', closeOutside, true)
    document.removeEventListener('focusin', closeOutside)
    document.removeEventListener('keydown', onKeydown)
  })
})
</script>

<template>
  <div ref="dock" class="creator-dock">
    <div class="dock-pill glass flex items-center rounded-full">
      <a
        :href="codeTokenUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="flex h-full items-center rounded-s-full ps-4 pe-3.5 text-xs"
      >
        What's CodeToken?<span class="sr-only"> (opens in a new tab)</span>
      </a>
      <span aria-hidden="true" class="h-4 w-px bg-white/15" />
      <UButton
        type="button"
        color="neutral"
        variant="ghost"
        class="relative h-full w-11 justify-center rounded-s-none rounded-e-full p-0 text-inherit"
        :aria-controls="open ? 'creator-projects' : undefined"
        :aria-expanded="open"
        aria-label="More from the creator"
        @click="open = !open"
      >
        <UIcon :name="open ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'" class="size-5" aria-hidden="true" />
      </UButton>
    </div>

    <Transition name="dock-panel">
      <section
        v-if="open"
        id="creator-projects"
        aria-labelledby="creator-heading"
        class="project-panel glass rounded-2xl p-3"
        :class="{ 'project-panel-wide': projects.length > 1 }"
      >
        <div class="flex items-center justify-between gap-2 ps-2 pb-2">
          <h2 id="creator-heading" class="text-xs font-medium text-balance sm:text-sm">More from the creator</h2>
          <a
            :href="`https://x.com/${creatorXUsername}`"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 font-sans text-xs font-medium text-white/75 hover:bg-white/10 hover:text-white"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" class="size-3.5 fill-current">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817-5.967 6.817H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            @{{ creatorXUsername }}<span class="sr-only"> on X (opens in a new tab)</span>
          </a>
        </div>
        <UiAsyncState :status="projects.length ? 'ready' : 'empty'">
          <template #empty>
            <p class="px-2 pb-1 text-xs text-white/65">No projects to show yet.</p>
          </template>
          <div class="project-grid grid gap-2">
            <a
              v-for="project in projects"
              :key="project.id"
              :href="project.url"
              target="_blank"
              rel="noopener noreferrer"
              class="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3 hover:border-white/20 hover:bg-white/10"
            >
              <img :src="project.logo" alt="" width="36" height="36" class="size-9 shrink-0 rounded-lg bg-white object-contain">
              <span class="min-w-0 flex-1 wrap-anywhere">
                <span class="block text-sm font-medium">{{ project.name }}</span>
                <span class="mt-1 block font-sans text-xs leading-relaxed text-white/70">{{ project.description }}</span>
              </span>
              <UIcon name="i-lucide-external-link" class="size-4 shrink-0 text-white/60" aria-hidden="true" />
              <span class="sr-only">Opens in a new tab</span>
            </a>
          </div>
        </UiAsyncState>
      </section>
    </Transition>
  </div>
</template>

<style scoped>
.creator-dock {
  --panel-gap: 12px;
  --panel-bg: color-mix(in srgb, var(--ui-color-neutral-950) 84%, transparent);
  --glass-border: 1px solid rgb(255 255 255 / 16%);
  position: relative;
  z-index: 12;
  width: fit-content;
  margin: 8px auto max(16px, var(--bottom-inset));
}

/* Keep a separate row on short screens or when the manual copy fallback is visible. */
@media (width >= 768px) and (height > 500px),
       (width <= 520px) and (height >= 568px), (height >= 660px) {
  .aster-content:not(:has(.manual-prompt)) + .creator-dock {
    position: absolute;
    inset-inline: 0;
    margin-block: 0;
    bottom: var(--bottom-inset);
  }
}

.glass {
  border: var(--glass-border);
  background: color-mix(in srgb, var(--ui-color-neutral-950) 65%, transparent);
  backdrop-filter: blur(18px) saturate(140%);
  box-shadow: inset 0 1px rgb(255 255 255 / 8%), 0 6px 24px rgb(0 0 0 / 20%);
}

.dock-pill {
  position: relative;
  z-index: 1;
  height: 40px;
  color: rgb(255 255 255 / 78%);
}

.dock-pill :is(a, button):hover,
.dock-pill button[aria-expanded="true"] {
  background: rgb(255 255 255 / 10%);
  color: white;
}

.creator-dock :is(a, button):focus-visible {
  outline: 2px solid white;
  outline-offset: -3px;
}

.project-panel {
  position: absolute;
  bottom: calc(100% + var(--panel-gap));
  left: 50%;
  translate: -50% 0;
  width: min(320px, 100vw - 32px);
  max-height: calc(100dvh - 96px);
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--panel-bg);
}

@media (max-width: 767px) {
  .project-panel {
    /* Keep the panel between the account header and the raised dock. */
    max-height: calc(100dvh - var(--brand-top) - 40px - var(--bottom-inset) - 40px - var(--panel-gap));
  }
}

.dock-pill button::after {
  content: "";
  position: absolute;
  top: calc(-1 * var(--panel-gap) - 2px);
  left: 50%;
  width: 12px;
  height: 12px;
  translate: -50% -50%;
  rotate: 45deg;
  clip-path: polygon(100% 0, 100% 100%, 0 100%);
  background: var(--panel-bg);
  border: var(--glass-border);
  pointer-events: none;
  opacity: 0;
}

.dock-pill button[aria-expanded="true"]::after {
  opacity: 1;
}

.project-panel-wide {
  width: min(660px, 100vw - 32px);
}

.project-grid {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 265px), 1fr));
}

@media (prefers-reduced-motion: no-preference) {
  .dock-pill button::after {
    transition: opacity 180ms ease, translate 180ms ease;
  }

  .dock-pill button[aria-expanded="false"]::after {
    translate: -50% calc(-50% + 10px);
  }

  .dock-panel-enter-active,
  .dock-panel-leave-active {
    transition: opacity 180ms ease, transform 180ms ease;
  }

  .dock-panel-enter-from,
  .dock-panel-leave-to {
    opacity: 0;
    transform: translateY(10px);
  }
}
</style>
