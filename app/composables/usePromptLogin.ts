import { nextTick, watch, type Ref } from 'vue'
import { isProduct, type Product } from '../../shared/wrapped/products.ts'

const key = 'wrapped:pending-agent'
const lifetime = 10 * 60 * 1000

// Clerk normally uses a popup. Only remember the public selection across a full redirect.
export function usePromptLogin(
  agent: Ref<Product | undefined>, owner: Ref<string | null | undefined>, login: Ref<boolean>,
  openLogin: () => void, consent: () => void,
) {
  let pending: { agent: Product, until: number } | undefined
  function clear() {
    pending = undefined
    try { sessionStorage.removeItem(key) }
    catch { /* In-memory popup flow works with storage disabled. */ }
  }
  function resume() {
    if (!pending || login.value || owner.value === undefined) return
    const selected = pending
    clear()
    if (owner.value && selected.agent === agent.value && selected.until > Date.now()) consent()
  }
  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
      if (isProduct(saved?.agent) && Number.isSafeInteger(saved.until) && saved.until > Date.now()) {
        pending = saved
        agent.value = saved.agent
      }
      else {
        if (saved) agent.value = undefined
        clear()
      }
    }
    catch { clear() }
    // Let the parent apply the restored v-model before opening consent.
    void nextTick(resume)
  }
  watch([owner, login], ([user, open], [, wasOpen]) => {
    // Closing while Clerk is still loading is also a cancellation.
    if (wasOpen && !open && !user) clear()
    else resume()
  }, { flush: 'post' })
  function begin() {
    if (!isProduct(agent.value)) return
    if (owner.value) return consent()
    if (login.value) return
    pending = { agent: agent.value, until: Date.now() + lifetime }
    try { sessionStorage.setItem(key, JSON.stringify(pending)) }
    catch { /* No storage is required for popup sign-in. */ }
    openLogin()
  }
  return { begin, restore }
}
