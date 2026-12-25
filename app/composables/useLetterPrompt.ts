import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { createLetterPrompt, isTaskId, letterProducts, type LetterProduct } from '../constants/letter-prompt.ts'
import { reportYear } from '../constants/prompt.ts'

type Action = 'create' | 'reissue' | 'replace'
export interface Slot {
  agent: LetterProduct
  taskId: string | null
  status: 'awaiting_letter' | 'queued' | 'processing' | 'received' | 'failed'
  tokenVersion: number | null
  canReplace: boolean
  recoverable: boolean
}
interface Collection { reportVersion?: number, reportId: string, version: number, slots: Slot[] }
class LetterError extends Error {}

async function request(path: string, signal: AbortSignal, payload?: object) {
  const response = await fetch('/api/' + path, {
    method: payload ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    headers: payload ? { 'Content-Type': 'application/json' } : {},
    body: payload && JSON.stringify(payload),
  })
  if (response.status === 401) throw new LetterError('Sign in again to request a letter.')
  if (response.status === 404) throw new LetterError('No matching report for this account. Check the report task ID.')
  if (response.status === 409) throw new LetterError('The task changed or is busy. Check the report again.')
  if (response.status === 429) throw new LetterError('Please wait a minute before trying again.')
  const { success, data } = await response.json()
  signal.throwIfAborted()
  if (success !== true || !data || (!payload && (response.status !== 200 || 'submissionToken' in data))) {
    throw new Error('INVALID_RESPONSE')
  }
  return { status: response.status, data }
}

// Keep only eligibility metadata. Previously received letters must never become another author's input.
export function parseSlot({ agent, taskId, status, tokenVersion, canReplace, recoverable }: Slot): Slot {
  if (!letterProducts.includes(agent) || !['awaiting_letter', 'queued', 'processing', 'received', 'failed'].includes(status)
    || typeof canReplace !== 'boolean' || typeof recoverable !== 'boolean'
    || (taskId === null ? tokenVersion !== null || status !== 'awaiting_letter' || canReplace || recoverable
      : !isTaskId(taskId) || !Number.isSafeInteger(tokenVersion) || tokenVersion! < 1)) throw new Error('INVALID_SLOT')
  return { agent, taskId, status, tokenVersion, canReplace, recoverable }
}

export function useLetterPrompt(owner: Ref<string | null | undefined>) {
  const reportTaskId = ref('')
  const current = shallowRef<Collection>()
  const text = ref('')
  const busy = ref(false)
  const notice = ref('')
  let operation: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let expires = 0

  function forget() {
    clearTimeout(timer)
    text.value = ''
    expires = 0
  }
  function reset() {
    operation?.abort()
    operation = undefined
    busy.value = false
    notice.value = ''
    current.value = undefined
    forget()
  }
  watch(reportTaskId, reset, { flush: 'sync' })
  watch(owner, () => {
    reportTaskId.value = ''
    reset()
  }, { flush: 'sync' })
  onScopeDispose(reset)
  function checkExpiry() {
    if (expires && expires <= Date.now()) {
      reset()
      notice.value = 'Letter prompt expired. Check the report again to reissue.'
    }
  }

  async function run(action: (signal: AbortSignal) => Promise<string | undefined>) {
    if (!owner.value || busy.value) return
    const controller = new AbortController()
    operation = controller
    busy.value = true
    notice.value = ''
    forget()
    try {
      const result = await action(controller.signal)
      controller.signal.throwIfAborted()
      return result
    }
    catch (error) {
      if (controller.signal.aborted) return
      current.value = undefined
      notice.value = error instanceof LetterError ? error.message : 'Could not verify this letter task. Check the report again.'
    }
    finally {
      if (operation === controller) {
        busy.value = false
        operation = undefined
      }
    }
  }

  function load() {
    return run(async (signal) => {
      const id = reportTaskId.value.trim()
      if (!isTaskId(id)) throw new LetterError('Enter the report task ID only, without a credential.')
      const { data: task } = await request('report-tasks/' + id, signal)
      signal.throwIfAborted()
      if (task.taskId !== id || task.year !== reportYear || !isTaskId(task.reportId)) throw new Error('INVALID_REPORT')
      if (task.status !== 'ready' || task.isCurrent !== true || !Number.isSafeInteger(task.version) || task.version < 1) {
        throw new LetterError('Letters require the current ready report. Check again after processing.')
      }
      const { data } = await request('reports/' + task.reportId + '/letters', signal)
      signal.throwIfAborted()
      if (data.reportId !== task.reportId || data.version !== task.version || data.year !== reportYear
        || !Array.isArray(data.slots) || data.slots.length !== data.expected) throw new Error('INVALID_COLLECTION')
      if (data.readOnly || task.readOnly) throw new LetterError('This archived report is read-only. Its saved letters are available in the report.')
      if (data.expected !== 1) throw new Error('INVALID_COLLECTION')
      const slot = parseSlot(data.slots[0])
      if (slot.agent !== task.agent) throw new Error('INVALID_SLOT')
      current.value = { reportVersion: task.reportVersion, reportId: task.reportId, version: task.version, slots: [slot] }
      return undefined
    })
  }

  // Called only on a deliberate action for a single product and a displayed generation.
  function prepare(slot: Slot, action: Action) {
    return run(async (signal) => {
      const scope = current.value
      if (!scope?.slots.includes(slot) || slot.status === 'received'
        || (action === 'create' ? slot.taskId !== null
          : !slot.taskId || (action === 'replace' ? !slot.canReplace
            : action !== 'reissue' || !['awaiting_letter', 'failed'].includes(slot.status)))) throw new Error('UNAVAILABLE')
      const { reportId, version } = scope
      const creating = action === 'create'
      const { status, data } = creating
        ? await request('reports/' + reportId + '/letter-tasks', signal, { agent: slot.agent, version })
        : await request('letter-tasks/' + slot.taskId + '/' + action, signal, { tokenVersion: slot.tokenVersion })
      signal.throwIfAborted()
      if (data.reportId !== reportId || data.version !== version || data.agent !== slot.agent
        || data.status !== 'awaiting_letter' || data.reused
        || (creating ? status !== 201 || data.reused !== false || data.tokenVersion !== 1
          : status !== 200 || data.taskId !== slot.taskId || data.tokenVersion !== slot.tokenVersion! + 1)) {
        throw new LetterError('Task changed. Check the report again before requesting another prompt.')
      }
      const retry = action === 'reissue' && slot.status === 'awaiting_letter' && slot.recoverable
      const prompt = createLetterPrompt(data, retry, globalThis.location?.origin)
      current.value = undefined
      text.value = prompt
      expires = Date.parse(data.expiresAt)
      timer = setTimeout(checkExpiry, expires - Date.now() + 1)
      return prompt
    })
  }

  return { reportTaskId, current, busy, notice, text, prepare, load, reset, checkExpiry }
}
