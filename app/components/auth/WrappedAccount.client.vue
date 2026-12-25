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
const reportsOpen = useState('wrapped-reports-open', () => false)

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
      <UserButton :appearance="{ elements: { avatarBox: { width: '36px', height: '36px' } } }" />
    </div>
    <UButton v-else color="neutral" variant="ghost" class="wrapped-sign-in" label="Sign in" @click="openLogin()" />
  </UiAsyncState>
</template>
