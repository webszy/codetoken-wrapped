import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { toPersonalLetterData, type LetterData } from '../utils/report/letter-data.ts'
import type { ReportKey } from './useEnvelopeTask.ts'
import { reportYear } from '../constants/prompt.ts'

export function reportProfile(user?: {
  fullName: string | null
  username: string | null
  firstName: string | null
  imageUrl: string
} | null) {
  return {
    nickname: user?.fullName?.trim() || user?.username?.trim() || user?.firstName?.trim() || '—',
    avatarUrl: user?.imageUrl?.startsWith('https://') ? user.imageUrl : '',
  }
}

// Tab-local, lifetime of this unlocked task only. Neither the payload nor the
// view model enters Nuxt's SSR payload, a global cache or browser storage.
export function usePersonalReport(key: Readonly<Ref<ReportKey | undefined>>, recheck: (status?: number) => void) {
  const report = shallowRef<LetterData>()
  const failed = ref(false)
  let active: AbortController | undefined

  async function load() {
    const scope = key.value
    if (!scope || active || report.value) return
    const { taskId, reportId, version } = scope
    failed.value = false
    const controller = new AbortController()
    active = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    try {
      const response = await fetch(`/api/reports/${reportId}/versions/${version}`, {
        method: 'GET', credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal,
        headers: { 'X-Report-Task': taskId, ...(scope.saved && { 'X-Report-View': 'saved' }) },
      })
      if (controller.signal.aborted) return
      if ([401, 403, 404].includes(response.status)) recheck(response.status)
      if (response.status !== 200) throw new Error()
      const result = await response.json()
      signal.throwIfAborted()
      const data = result?.data
      if (result?.success !== true || data?.taskId !== taskId || data.reportId !== reportId
        || data.version !== version || data.report?.metadata?.year !== reportYear) throw new Error()
      report.value = toPersonalLetterData(data.report)
    }
    catch {
      if (!controller.signal.aborted) failed.value = true
    }
    finally {
      if (active === controller) active = undefined
    }
  }

  function clear() {
    active?.abort()
    active = undefined
    failed.value = false
    report.value = undefined
  }

  watch(key, () => {
    clear()
    void load()
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(clear)
  return { report, failed, load }
}
