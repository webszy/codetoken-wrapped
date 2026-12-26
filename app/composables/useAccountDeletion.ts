import { computed, ref, watch, type Ref } from 'vue'

interface AccountSession {
  id: string
  getToken: (options: { skipCache: boolean }) => Promise<string | null>
}

const verify = 'Sign out and sign back in to verify your identity, then try again.'
const retry = 'We couldn’t confirm account deletion. Check your connection and try again.'

export function useAccountDeletion(
  session: Ref<AccountSession | null | undefined>,
  deleted: (sessionId: string) => void | Promise<void>,
) {
  const open = ref(false)
  const confirmation = ref('')
  const busy = ref(false)
  const error = ref('')
  const canDelete = computed(() => !!session.value && open.value && !busy.value && confirmation.value === 'DELETE')

  function reset() {
    open.value = false
    confirmation.value = ''
    error.value = ''
  }

  // A fresh session always requires a fresh confirmation, including in another tab.
  watch(() => session.value?.id, reset, { flush: 'sync' })

  function show() {
    if (!session.value || busy.value) return
    reset()
    open.value = true
  }

  async function submit() {
    const current = session.value
    if (!canDelete.value || !current) return
    busy.value = true
    error.value = ''
    try {
      const token = await current.getToken({ skipCache: true })
      if (!open.value || session.value?.id !== current.id) return
      if (!token) {
        error.value = verify
        return
      }
      // A cookie could switch accounts between opening this modal and submitting.
      const response = await fetch('/api/account', {
        method: 'DELETE', credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({ confirmation: 'DELETE' }), signal: AbortSignal.timeout(30000),
      })
      const result = await response.json()
      if (response.status === 200 && result?.success === true && result.data?.status === 'deleted') {
        reset()
        await deleted(current.id)
      }
      else if (response.status === 401 || result?.code === 'REVERIFICATION_REQUIRED') error.value = verify
      else if (result?.code === 'DELETION_PENDING') error.value = 'Deletion has started and will continue automatically. You can safely try again.'
      else if (response.status === 429) error.value = 'Too many attempts. Wait a minute and try again.'
      else error.value = retry
    }
    catch { error.value = retry }
    finally { busy.value = false }
  }

  return { open, show, confirmation, busy, error, canDelete, submit }
}
