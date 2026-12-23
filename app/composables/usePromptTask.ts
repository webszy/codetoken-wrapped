import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { createTaskPrompt, reportYear, type PromptTicket } from '../constants/prompt.ts'
import type { RainAgent } from '../constants/rain-content.ts'

type Task = Omit<PromptTicket, 'submissionToken'> & {
  status: 'awaiting_upload' | 'queued' | 'processing' | 'ready' | 'failed' | 'expired'
  tokenVersion: number
  submissionToken?: string
  reused?: boolean
  canCancel?: boolean
  recoverable?: boolean
  isCurrent?: boolean
}
type Decision = { description: string, action?: 'reissue' | 'create', canCancel?: boolean }
const base = '/api/report-tasks'
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

class TaskError extends Error {}

async function request(agent: RainAgent, signal: AbortSignal, id?: string, change?: 'cancel' | 'reissue', version?: number) {
  const body = change ? { tokenVersion: version } : id ? undefined : { agent }
  const path = id ? base + '/' + id + (change ? '/' + change : '') : base
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body && JSON.stringify(body),
  })
  if (response.status === 401) throw new TaskError('Your session ended. Refresh the page and sign in again.')
  if (response.status === 429) throw new TaskError('Too many requests. Please wait a minute and try again.')
  if (response.status === 409) throw new TaskError('The task changed or is busy. Try again in a moment.')
  if (!response.ok) throw new Error('TASK_UNAVAILABLE')
  const { success, data } = await response.json() as { success: boolean, data: Task }
  if (!success || !data || !uuid.test(data.taskId) || (id && data.taskId !== id)
    || data.year !== reportYear || data.agent !== agent || !Number.isSafeInteger(data.tokenVersion)
    || data.tokenVersion < 1 || !Number.isFinite(Date.parse(data.expiresAt))
    || (change && data.tokenVersion !== version! + 1)) throw new Error('INVALID_TASK')
  return data
}

// Private tickets live only in this component's scope. Never put them in the Nuxt payload.
export function usePromptTask(agent: Ref<RainAgent>, owner: Ref<string | null | undefined>) {
  const text = shallowRef('')
  const busy = ref(false)
  const notice = ref('')
  const decision = shallowRef<Decision>()
  let known: { id: string, version: number } | undefined
  let expires = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let operation: AbortController | undefined

  function clearText() {
    clearTimeout(timer)
    text.value = ''
    expires = 0
  }

  function reset() {
    operation?.abort()
    operation = undefined
    busy.value = false
    known = undefined
    decision.value = undefined
    notice.value = ''
    clearText()
  }
  watch([agent, owner], reset, { flush: 'sync' })
  onScopeDispose(reset)

  function checkExpiry() {
    if (expires && expires <= Date.now()) {
      clearText()
      notice.value = 'Your prompt expired. Choose Copy Prompt to get a new one.'
    }
  }

  function explain(task: Task): Decision {
    if (task.status === 'ready') {
      return { description: task.isCurrent
        ? 'Your report is ready. A new task keeps this report until another report is ready.'
        : 'This task has finished. Your current report will stay available.', action: 'create' }
    }
    if (task.status === 'failed' || (task.status === 'expired' && !task.canCancel)) {
      return { description: 'This task is closed. You can start another one.', action: 'create' }
    }
    const canCancel = task.canCancel === true && task.recoverable === true
    if (task.status === 'queued' || task.status === 'processing') {
      return { description: canCancel
        ? 'This task is taking longer than usual. You can wait or cancel it before starting over.'
        : 'Your report is already in progress. Please check again later.', canCancel }
    }
    if (task.status !== 'awaiting_upload' && task.status !== 'expired') throw new Error('INVALID_STATUS')
    const reason = task.status === 'expired' ? 'The previous credential expired.' : 'You already have a pending task.'
    return { action: 'reissue', canCancel, description: reason + ' Reissuing disables the previous prompt.'
      + (canCancel ? ' Only the original data can be retried. Cancel this task to start over with different data.' : '') }
  }

  async function prepare(action: 'check' | 'create' | 'reissue' | 'cancel' = 'check') {
    if (!owner.value || busy.value) return
    if (action === 'cancel' ? !decision.value?.canCancel : action !== 'check' && action !== decision.value?.action) return
    const source = agent.value
    const controller = new AbortController()
    operation = controller
    const { signal } = controller
    busy.value = true
    notice.value = ''
    try {
      checkExpiry()
      const change = action === 'reissue' || action === 'cancel' ? action : undefined
      if (change && !known) throw new Error('NO_TASK')
      const id = action === 'create' ? undefined : known?.id
      let task = await request(source, signal, id, change, known?.version)
      signal.throwIfAborted()
      if (change === 'cancel') {
        if (task.status !== 'expired') throw new Error('CANCEL_UNCONFIRMED')
        clearText()
        known = undefined
        decision.value = { description: 'Task cancelled. Your saved report is unchanged.', action: 'create' }
        return
      }
      if (!id && task.reused === true) {
        task = await request(source, signal, task.taskId)
        signal.throwIfAborted()
      }
      const same = known?.id === task.taskId && known.version === task.tokenVersion
      known = { id: task.taskId, version: task.tokenVersion }
      decision.value = undefined
      checkExpiry()
      if (task.status === 'awaiting_upload' && same && text.value && expires === Date.parse(task.expiresAt)) {
        return text.value
      }
      clearText()
      if (task.status !== 'awaiting_upload' || !task.submissionToken) {
        decision.value = explain(task)
        return
      }
      if (Date.parse(task.expiresAt) <= Date.now()) {
        decision.value = explain({ ...task, status: 'expired', canCancel: true })
        return
      }
      const prompt = createTaskPrompt(source, { ...task, submissionToken: task.submissionToken })
      expires = Date.parse(task.expiresAt)
      timer = setTimeout(checkExpiry, expires - Date.now() + 1)
      text.value = prompt
      return prompt
    }
    catch (error) {
      if (signal.aborted) return
      clearText()
      decision.value = undefined
      notice.value = error instanceof TaskError ? error.message : 'Could not prepare your prompt. Check your connection and try again.'
    }
    finally {
      if (operation === controller) {
        busy.value = false
        operation = undefined
      }
    }
  }

  return { text, busy, notice, decision, prepare, reset, checkExpiry }
}
