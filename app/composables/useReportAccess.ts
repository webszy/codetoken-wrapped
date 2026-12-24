import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { isTaskId, letterProducts } from '../constants/letter-prompt.ts'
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
  version: number
  taskId: string
}
export interface Attempt {
  taskId: string
  agent: RainAgent
  status: keyof typeof taskLabels
}
interface Overview {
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
  return true
}

function coverageLabel(item: Version) {
  const end = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: item.timeZone }).format(Date.parse(item.endAt))
  return item.coverage === 'success' && item.tokenCoverage === 'complete' && item.omittedRecords === 0
    && end !== String(reportYear) ? 'Complete' : 'Partial'
}

// Only the dialog's open flag is shared. Private records are discarded on
// close or identity change, including any responses still in flight.
export function useReportAccess(owner: Ref<string | null | undefined>, open: Ref<boolean>) {
  const overview = shallowRef<Overview | null>(null)
  const history = shallowRef<{ versions: (Version & { coverageLabel: string })[], next: number | null }>()
  const state = ref<'loading' | 'error' | 'ready'>('loading')
  const listing = ref(false)
  let active: AbortController | undefined

  function clear() {
    active?.abort()
    active = undefined
    overview.value = null
    history.value = undefined
    listing.value = false
    state.value = 'loading'
  }

  async function load(versions = false, before?: number) {
    if (!owner.value || !open.value || active) return
    const id = overview.value?.reportId
    if (versions && !id) return
    const controller = new AbortController()
    active = controller
    state.value = 'loading'
    listing.value = versions
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    try {
      const path = versions ? id + '/versions' : 'overview'
      const response = await fetch('/api/reports/' + path, {
        method: 'GET', credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal,
        headers: before ? { 'X-Before-Version': String(before) } : {},
      })
      if (response.status !== 200) throw new Error()
      const result = await response.json()
      signal.throwIfAborted()
      if (result?.success !== true) throw new Error()
      if (versions) {
        const page: History = result.data
        if (page.reportId !== id || page.year !== reportYear || !Array.isArray(page.versions)
          || page.versions.length > 10 || (page.next !== null && !positive(page.next))
          || !page.versions.every(validVersion)) throw new Error()
        history.value = {
          next: page.next,
          versions: page.versions.map(item => ({ ...item, coverageLabel: coverageLabel(item) })),
        }
      }
      else {
        const report: Overview | null = result.data
        if (report !== null && (report.year !== reportYear || !isTaskId(report.reportId)
          || (report.current !== null && !validSaved(report.current))
          || !Array.isArray(report.tasks) || !report.tasks.every(t => isTaskId(t.taskId)
            && rainAgents.includes(t.agent) && Object.hasOwn(taskLabels, t.status)))) throw new Error()
        overview.value = report
        history.value = undefined
      }
      state.value = 'ready'
    }
    catch {
      if (controller.signal.aborted) return
      overview.value = null
      history.value = undefined
      state.value = 'error'
    }
    finally {
      if (active === controller) active = undefined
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
  return { overview, listing, history, state, load }
}
