<script setup lang="ts">
import { useClerk, useUser } from '@clerk/nuxt/composables'
import { UserButton } from '@clerk/nuxt/components'

const clerk = useClerk()
const { isLoaded, isSignedIn, user } = useUser()
const failed = ref(false)
const ready = computed(() => isLoaded.value && clerk.value?.loaded)
// Only the authenticated identity travels between components. Task credentials never do.
const promptOwner = useState<string | null | undefined>('wrapped-prompt-owner')
watchEffect(() => {
  promptOwner.value = ready.value ? (isSignedIn.value ? user.value?.id : null) : undefined
}, { flush: 'sync' })
onBeforeUnmount(() => { promptOwner.value = undefined })

const status = computed(() => failed.value ? 'error' : ready.value ? 'ready' : 'loading')
const { reportLinksEnabled } = useRuntimeConfig().public
const owner = computed(() => reportLinksEnabled === true && ready.value && isSignedIn.value ? user.value?.id : undefined)
const reportsOpen = useState('wrapped-reports-open', () => false)
const toast = useToast()
const { report, open, status: stats, pending, refresh, changeSharing } = useReportLink(owner, (title, error) => {
  toast.add({
    title, duration: error ? 4500 : 2000, close: false, progress: false,
    color: error ? 'error' : 'secondary', icon: error ? 'i-lucide-circle-alert' : 'i-lucide-check',
    class: 'dark bg-neutral-950/90 ring-secondary-200/20 backdrop-blur-xl rounded-2xl shadow-sm',
  })
})
const metrics = [
  { key: 'views', label: 'Views', icon: 'i-lucide-eye' },
  { key: 'likes', label: 'Likes', icon: 'i-lucide-heart' },
] as const
const format = new Intl.NumberFormat('en-US')

// A report may have finished generating while the owner was away.
function onFocus() {
  if (!report.value && stats.value !== 'loading') void refresh()
}
onMounted(() => window.addEventListener('focus', onFocus))
onBeforeUnmount(() => window.removeEventListener('focus', onFocus))

// The SDK reports failed script downloads to the console. Give visitors a retry too.
const timeout = setTimeout(() => { if (!ready.value) failed.value = true }, 15000)
watch(ready, (loaded) => {
  if (loaded) failed.value = false
})
onBeforeUnmount(() => clearTimeout(timeout))

const { open: openLogin } = useLoginModal()

function retry() {
  window.location.reload()
}
</script>

<template>
  <UiAsyncState :status="status" title="Loading account">
    <template #loading>
      <USkeleton class="h-9 w-20 rounded-full bg-white/10" />
      <span class="sr-only">Loading account</span>
    </template>
    <template #error>
      <div role="alert" class="flex flex-col items-end text-xs text-white">
        <UButton size="sm" color="neutral" variant="outline" class="rounded-full" @click="retry">
          Retry sign in
        </UButton>
        <span class="mt-1 font-sans">Clerk unavailable</span>
      </div>
    </template>

    <div v-if="isSignedIn && user" class="report-controls flex items-center gap-2 sm:gap-3">
      <UButton
        color="neutral" variant="ghost" class="account-pill px-3" aria-haspopup="dialog"
        aria-label="My 2026 Wrapped" trailing-icon="i-lucide-chevron-down" @click="reportsOpen = true"
      >
        My 2026
      </UButton>
      <div v-if="reportLinksEnabled === true" class="account-pill flex items-center">
        <UButton
          :to="report?.path" :disabled="!report" external target="_blank" rel="noopener" referrerpolicy="origin"
          color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-up-right"
          class="link-control h-full gap-1 rounded-s-full rounded-e-none ps-3 pe-2 text-xs max-[380px]:ps-2 max-[380px]:text-[10px]"
          :ui="{ trailingIcon: 'size-4 text-secondary-200' }"
        >
          My Link
        </UButton>
        <span class="h-4 w-px bg-white/15" aria-hidden="true" />
        <UPopover
          v-model:open="open"
          :content="{ align: 'end', sideOffset: 10, collisionPadding: 12 }"
          :ui="{ content: 'wrapped-link-panel dark z-50 w-60 max-w-[calc(100vw-24px)] max-h-(--reka-popover-content-available-height) overflow-y-auto rounded-2xl bg-neutral-950/85 p-1.5 shadow-md ring-secondary-200/20 backdrop-blur-xl data-[state=open]:animate-none data-[state=closed]:animate-none' }"
        >
          <UButton
            aria-label="Manage report link" :disabled="!report || !!pending"
            color="neutral" variant="ghost" icon="i-lucide-chevron-down"
            class="link-control h-full w-9 justify-center rounded-s-none rounded-e-full p-0"
            :ui="{ leadingIcon: ['size-4 motion-safe:transition-transform', open && 'rotate-180'] }"
          />
          <template #content>
            <div class="report-menu" aria-label="Report sharing">
              <div class="mb-1.5 mx-1 border-b border-white/10 py-3 text-center">
                <UiAsyncState :status="stats">
                  <template #loading>
                    <div class="grid h-12 grid-cols-2 place-items-center" aria-hidden="true">
                      <USkeleton v-for="item in metrics" :key="item.key" class="h-9 w-16 bg-white/10" />
                    </div>
                    <span class="sr-only">Loading report statistics</span>
                  </template>
                  <template #error>
                    <p role="alert" class="grid h-12 place-items-center text-xs text-secondary-100">
                      Could not load report details
                    </p>
                  </template>
                  <dl v-if="report" class="grid grid-cols-2 divide-x divide-white/10">
                    <div v-for="item in metrics" :key="item.key" class="px-1">
                      <dt class="flex items-center justify-center gap-1.5 text-xs text-secondary-100/85">
                        <UIcon :name="item.icon" class="size-4 text-secondary-300" aria-hidden="true" />
                        {{ item.label }}
                      </dt>
                      <dd class="mt-1 text-xl font-medium tabular-nums text-white wrap-anywhere">
                        {{ format.format(report[item.key]) }}
                      </dd>
                    </div>
                  </dl>
                </UiAsyncState>
              </div>
              <UButton
                color="neutral" variant="ghost" icon="i-lucide-share-2" class="link-control menu-action"
                :loading="pending === 'share'" :disabled="!!pending || stats !== 'ready'"
                @click="changeSharing(true)"
              >
                Share
              </UButton>
              <UButton
                color="neutral" variant="ghost" icon="i-lucide-link-2-off" class="link-control menu-action"
                :loading="pending === 'stop'" :disabled="!!pending || stats !== 'ready' || !report?.isPublic"
                @click="changeSharing(false)"
              >
                Stop Sharing
              </UButton>
            </div>
          </template>
        </UPopover>
      </div>
      <UserButton :appearance="{ elements: { avatarBox: { width: '36px', height: '36px' } } }" />
    </div>
    <UButton v-else color="neutral" variant="ghost" class="account-pill px-5" @click="openLogin()">
      Sign In
    </UButton>
  </UiAsyncState>
</template>

<style scoped>
.link-control {
  color: var(--ui-color-secondary-50);
  outline-color: var(--ui-color-secondary-200);
}

.account-pill .link-control {
  color: inherit;
  font-weight: inherit;
}

.link-control:focus-visible {
  outline-width: 2px;
  outline-offset: -2px;
}

.link-control:disabled {
  opacity: .45;
}

.link-control:not(:disabled):is(:hover, [aria-expanded="true"], :focus-visible) {
  background: color-mix(in srgb, var(--ui-color-secondary-400) 18%, transparent);
  color: white;
}

.menu-action {
  width: 100%;
  min-height: 40px;
  padding-inline: 12px;
  gap: 10px;
  border-radius: var(--radius-xl);
}

.menu-action :deep([data-slot="leadingIcon"]) {
  color: var(--ui-color-secondary-300);
}

@media (prefers-reduced-motion: no-preference) {
  :global(.wrapped-link-panel[data-state="open"]) {
    animation: reveal 150ms ease-out;
  }

  @keyframes reveal {
    from { opacity: 0; transform: translateY(-4px); }
  }
}
</style>
