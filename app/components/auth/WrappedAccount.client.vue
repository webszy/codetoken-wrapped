<script setup lang="ts">
import { useClerk, useSession, useUser } from '@clerk/nuxt/composables'
import { UserButton } from '@clerk/nuxt/components'

const clerk = useClerk()
const { isLoaded, isSignedIn, user } = useUser()
const { session } = useSession()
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
const active = computed(() => isSignedIn.value && user.value && session.value?.user?.id === user.value.id ? session.value : null)
const { open, show, confirmation, busy, error, canDelete, submit } = useAccountDeletion(active, finishDeletion)
const notify = useSharingNotice()
const success = 'Your account has been deleted.'
const noticeKey = 'wrapped:account-deleted'

onMounted(() => {
  try {
    const expires = Number(sessionStorage.getItem(noticeKey))
    sessionStorage.removeItem(noticeKey)
    if (expires > Date.now()) notify(success)
  }
  catch { /* Storage can be disabled. */ }
})

async function finishDeletion(sessionId: string) {
  // Never sign out another account selected while the Worker was responding.
  if (session.value && session.value.id !== sessionId) return
  reportsOpen.value = false
  promptOwner.value = null
  let saved = false
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('wrapped:')) sessionStorage.removeItem(key)
    }
    sessionStorage.setItem(noticeKey, String(Date.now() + 60000))
    saved = true
  }
  catch { notify(success) }
  try {
    // The Worker has already revoked this session. Bound the client cleanup
    // and reload to discard all in-memory report and prompt state.
    await Promise.race([
      clerk.value?.signOut(() => {}, { sessionId }),
      new Promise(resolve => setTimeout(resolve, 3000)),
    ])
  }
  catch { /* The session may already be gone. */ }
  if (!saved) await new Promise(resolve => setTimeout(resolve, 2000))
  window.location.replace('/')
}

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
      <UserButton :appearance="{ elements: { avatarBox: { width: '36px', height: '36px' } } }">
        <UserButton.MenuItems>
          <UserButton.Action label="manageAccount" />
          <UserButton.Action label="signOut" />
          <UserButton.Action label="Delete Account" @click="show">
            <template #labelIcon>
              <UIcon name="i-lucide-trash-2" class="wrapped-delete-icon size-4" aria-hidden="true" />
            </template>
          </UserButton.Action>
        </UserButton.MenuItems>
      </UserButton>
    </div>
    <UButton v-else color="neutral" variant="ghost" class="wrapped-sign-in" label="Sign in" @click="openLogin()" />
  </UiAsyncState>
  <UModal
    v-if="active" v-model:open="open" scrollable :close="false" :dismissible="!busy"
    title="Delete your account?"
    description="This will permanently delete your account, annual reports, and all shared links. This action cannot be undone."
    :ui="{
      overlay: 'z-50 overscroll-contain bg-neutral-950/60 backdrop-blur-[3px] motion-reduce:animate-none!',
      content: 'dark max-w-[30rem] divide-y-0 rounded-3xl bg-neutral-950/90 ring-secondary-200/20 shadow-md backdrop-blur-xl motion-reduce:animate-none!',
      header: 'min-h-0 px-5 pt-5 pb-0 sm:px-6 sm:pt-6',
      title: 'font-[Unbounded,system-ui,sans-serif] text-lg font-medium tracking-tight text-neutral-50 sm:text-xl',
      description: 'mt-3 leading-relaxed text-neutral-300',
      body: 'space-y-3 p-5 text-sm text-neutral-200 sm:p-6',
      footer: 'flex-wrap justify-end gap-2 px-5 pt-0 pb-5 sm:px-6 sm:pb-6 [&_button]:rounded-full [&_button]:min-h-11',
    }"
  >
    <template #body>
      <label for="delete-account-confirmation" class="block">Type <strong>DELETE</strong> to confirm.</label>
      <UInput
        id="delete-account-confirmation" v-model="confirmation" class="w-full" size="xl" color="secondary"
        :disabled="busy" autocomplete="off" :spellcheck="false" autocapitalize="off" autocorrect="off"
      />
      <UiAsyncState v-if="error" status="error" :title="error" />
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" :disabled="busy" @click="open = false">Cancel</UButton>
      <UButton color="error" :loading="busy" :disabled="!canDelete" @click="submit">Delete Account</UButton>
    </template>
  </UModal>
</template>

<style>
/* Clerk mounts the menu outside this component. Only style the custom action. */
:is(button, [role="menuitem"]):has(.wrapped-delete-icon) {
  border-top: 1px solid var(--ui-color-neutral-700) !important;
  color: var(--ui-color-error-400) !important;
}

:is(button, [role="menuitem"]):has(.wrapped-delete-icon) * {
  color: inherit !important;
}
</style>
