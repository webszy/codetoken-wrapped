import { observeTask } from '../utils/analytics/events.ts'
import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { isShareId, shareLink } from '../../shared/wrapped/sharing.ts'
import { isTaskId, letterProducts } from '../constants/letter-prompt.ts'
import { isProduct, type Product } from '../../shared/wrapped/products.ts'
import { reportYear } from '../constants/prompt.ts'
import { rainAgents, type RainAgent } from '../constants/rain-content.ts'

export const taskLabels = {
  awaiting_upload: 'Waiting for upload',
  expired: 'Prompt expired',
  queued: 'Queued',
  processing: 'Processing',
  failed: 'Failed',
}
interface Saved {
  reportVersion: number
  version: number
  taskId: string
}
export interface Attempt {
  taskId: string
  agent: RainAgent
  status: keyof typeof taskLabels
  credentialExpired?: boolean
}
export interface Overview {
  views: number
  likes: number
  shareId: string
  shareUrl: string
  isPublic: boolean
  agent: Product | 'legacy'
  deleting: boolean
  activeDays: number | null
  totalTokens: number | null
  year: number
  reportId: string
  current: Saved | null
  tasks: Attempt[]
}
interface Version extends Saved {
  agent: RainAgent
  generatedAt: string
  endAt: string
  timeZone: string
  totalTokens: number | null
  coverage: string
  tokenCoverage: string
  omittedRecords: number | null
  received: number
  isCurrent: boolean
}
interface History {
  year: number
  reportId: string
  versions: Version[]
  next: number | null
}

const positive = (value: number) => Number.isSafeInteger(value) && value > 0
const validSaved = (value: Saved) => isTaskId(value.taskId) && positive(value.version)

export function privateReportPath(item: { taskId: string, version?: number }) {
  const base = `/report/${reportYear}?task=${item.taskId}`
  return item.version ? base + '&version=' + item.version : base
}

function validVersion(item: Version) {
  if (!validSaved(item) || !rainAgents.includes(item.agent) || typeof item.isCurrent !== 'boolean'
    || !Number.isFinite(Date.parse(item.generatedAt)) || !Number.isFinite(Date.parse(item.endAt))
    || !item.timeZone || !Number.isInteger(item.received) || item.received < 0 || item.received > letterProducts.length
    || (item.totalTokens !== null && (!Number.isSafeInteger(item.totalTokens) || item.totalTokens < 0))) return false
  return positive(item.reportVersion)
}

function coverageLabel(item: Version) {
  const end = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: item.timeZone }).format(Date.parse(item.endAt))
  return item.coverage === 'success' && item.tokenCoverage === 'complete' && item.omittedRecords === 0
    && end !== String(reportYear) ? 'Complete' : 'Partial'
}

// Only the dialog's open flag is shared. Private records are discarded on
// close or identity change, including any responses still in flight.
export function useReportAccess(owner: Ref<string | null | undefined>, open: Ref<boolean>) {
  const reports = shallowRef<Overview[]>([])
  const selected = ref<string>()
  const removing = ref<string>()
  let retry: ReturnType<typeof setTimeout> | undefined
  const history = shallowRef<{ versions: (Version & { coverageLabel: string })[], next: number | null }>()
  const state = ref<'idle' | 'loading' | 'error' | 'ready' | 'refreshing'>('idle')
  const listing = ref(false)
  const refreshFailed = ref(false)
  // An empty overview is a successful read. Keep the four creation entries.
  const panelState = computed(() => state.value === 'ready' && !listing.value && !reports.value.length
    ? 'empty' : state.value)
  let active: AbortController | undefined

  function clear() {
    clearTimeout(retry)
    removing.value = undefined
    active?.abort()
    active = undefined
    reports.value = []
    selected.value = undefined
    history.value = undefined
    listing.value = false
    refreshFailed.value = false
    state.value = 'idle'
  }

  async function load(id?: string, before?: number) {
    if (!owner.value || !open.value || active) return
    const target = reports.value.find(r => r.reportId === id)
    if (id && (!target || target.deleting)) return
    selected.value = id
    const controller = new AbortController()
    active = controller
    const refreshing = !id && !listing.value && state.value === 'ready'
    refreshFailed.value = false
    state.value = refreshing ? 'refreshing' : 'loading'
    listing.value = !!id
    let retainList = refreshing && reports.value.length > 0
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    try {
      const path = id ? id + '/versions' : 'overview'
      const response = await fetch('/api/reports/' + path, {
        method: 'GET', credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal,
        headers: before ? { 'X-Before-Version': String(before) } : { 'X-Report-View': 'list' },
      })
      if (response.status !== 200) {
        if (response.status !== 429 && response.status < 500) retainList = false
        throw new Error()
      }
      retainList = false
      const result = await response.json()
      signal.throwIfAborted()
      if (result?.success !== true) throw new Error()
      if (id) {
        const page: History = result.data
        if (page.reportId !== id || page.year !== reportYear || !Array.isArray(page.versions)
          || page.versions.length > 10 || (page.next !== null && !positive(page.next))
          || !page.versions.every(item => validVersion(item) && (target?.agent === 'legacy'
            || target?.agent === item.agent))) throw new Error()
        history.value = {
          next: page.next,
          versions: page.versions.map(item => ({ ...item, coverageLabel: coverageLabel(item) })),
        }
      }
      else {
        const list: Overview[] = result.data
        if (!Array.isArray(list) || list.length > 5 || new Set(list.map(r => r.agent)).size !== list.length
          || list.some(r => !isTaskId(r.reportId) || r.year !== reportYear || (!isProduct(r.agent) && r.agent !== 'legacy')
            || (r.agent !== 'legacy' && (!isShareId(r.shareId) || r.shareUrl !== shareLink(r.shareId).shareUrl
              || ![r.views, r.likes].every(n => Number.isSafeInteger(n) && n >= 0) || typeof r.isPublic !== 'boolean'))
            || typeof r.deleting !== 'boolean' || (r.current !== null && !validSaved(r.current))
            || !Array.isArray(r.tasks) || r.tasks.length > (r.agent === 'legacy' ? 5 : 1)
            || new Set(r.tasks.map(t => t.taskId)).size !== r.tasks.length
            || new Set(r.tasks.map(t => t.agent)).size !== r.tasks.length
            || !r.tasks.every(t => isTaskId(t.taskId)
              && (t.credentialExpired === undefined || typeof t.credentialExpired === 'boolean')
              && rainAgents.includes(t.agent) && Object.hasOwn(taskLabels, t.status)))) throw new Error()
        reports.value = list
        for (const report of list) {
          if (report.deleting) continue
          if (report.current) observeTask(report.current.taskId, 'ready', report.agent, 'management')
          for (const task of report.tasks) observeTask(task.taskId, task.status, task.agent, 'management')
        }
        history.value = undefined
      }
      state.value = 'ready'
    }
    catch {
      if (controller.signal.aborted || active !== controller) return
      if (retainList) {
        state.value = 'ready'
        refreshFailed.value = true
        return
      }
      reports.value = []
      history.value = undefined
      state.value = 'error'
    }
    finally {
      if (active === controller) active = undefined
    }
  }

  async function remove(id: string) {
    if (!owner.value || !open.value || active || removing.value || !reports.value.some(row => row.reportId === id)) return
    clearTimeout(retry)
    removing.value = id
    const controller = new AbortController()
    active = controller
    let pending = false
    try {
      const response = await fetch('/api/reports/' + id, { method: 'DELETE', credentials: 'same-origin',
        cache: 'no-store', redirect: 'error', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) })
      if (response.status !== 404) {
        const result = await response.json()
        if (result.success !== true || result.data.reportId !== id
          || !(response.status === 200 && result.data.status === 'deleted' || response.status === 202 && result.data.status === 'deleting')) throw new Error()
        pending = response.status === 202
      }
      controller.signal.throwIfAborted()
      if (typeof window !== 'undefined' && window.BroadcastChannel) {
        const channel = new BroadcastChannel('wrapped:report-deletion')
        channel.postMessage(id)
        channel.close()
      }
      reports.value = pending
        ? reports.value.map(r => r.reportId === id ? { ...r, deleting: true, current: null, tasks: [] } : r)
        : reports.value.filter(r => r.reportId !== id)
      if (pending) retry = setTimeout(() => void remove(id), 8000)
    }
    catch {
      if (!controller.signal.aborted) state.value = 'error'
    }
    finally {
      if (controller === active) {
        active = undefined
        removing.value = undefined
      }
    }
  }

  watch(owner, () => {
    open.value = false
    clear()
  }, { flush: 'sync' })
  watch(open, (value) => {
    clear()
    if (value) void load()
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(clear)
  return { reports, selected, listing, history, state, panelState, refreshFailed, load, remove, removing }
}
