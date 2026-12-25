import { referralHeaders } from '../utils/report/distribution.ts'
import { observeTask, promptParams, track } from '../utils/analytics/events.ts'
import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { createTaskPrompt, reportYear, type PromptTicket } from '../constants/prompt.ts'
import { isProduct, type Product } from '../../shared/wrapped/products.ts'

type Task = Omit<PromptTicket, 'submissionToken'> & {
  reportId: string
  status: 'awaiting_upload' | 'queued' | 'processing' | 'ready' | 'failed' | 'expired'
  tokenVersion: number
  submissionToken?: string
  reused?: boolean
  cancelled?: boolean
  canCancel?: boolean
  recoverable?: boolean
  isCurrent?: boolean
}
type Decision = { description: string, action?: 'reissue' | 'create', canCancel?: boolean }
const base = '/api/report-tasks'
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

class TaskError extends Error {}
class TemporaryError extends TaskError {}

async function request(agent: Product, signal: AbortSignal, id?: string, change?: 'cancel' | 'reissue', version?: number, reportId?: string) {
  const body = change ? { tokenVersion: version } : id ? undefined
    : reportId ? { operation: 'regenerate', agent, reportId } : { operation: 'create', agent }
  const path = id ? base + '/' + id + (change ? '/' + change : '') : base
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    headers: body ? { 'Content-Type': 'application/json', ...(!id && referralHeaders()) } : {},
    body: body && JSON.stringify(body),
  }).catch(() => { throw new TemporaryError('Could not reach the task service. Check your connection and try again.') })
  if (response.status === 401) throw new TaskError('Your session ended. Refresh the page and sign in again.')
  if (response.status === 429) throw new TemporaryError('Too many requests. Please wait a minute and try again.')
  if (response.status >= 500) throw new TemporaryError('The task service is unavailable. Please try again later.')
  if (response.status === 400) {
    const error = await response.json().catch(() => null)
    if (response.headers.get('X-Wrapped-Recovery') === 'CLIENT_UPDATE_REQUIRED') {
      throw new TaskError('CodeToken Wrapped has been updated. Refresh this page, check My Wrapped and copy a new prompt.')
    }
    // An old Worker rejects both new operation shapes with INVALID_REQUEST.
    // This is ambiguous, so offer recovery without assuming version skew.
    if (!id && error?.code === 'INVALID_REQUEST') {
      throw new TaskError('The task request was rejected. Refresh this page and check My Wrapped before trying again.')
    }
  }
  if (response.status === 409 && !id) throw new TaskError('Report changed. Open My Wrapped to check the latest version.')
  if (response.status === 409) throw new TaskError('The task changed or is busy. Try again in a moment.')
  if (!response.ok) throw new Error('TASK_UNAVAILABLE')
  const { success, data } = await response.json() as { success: boolean, data: Task }
  if (success !== true || !data || typeof data.taskId !== 'string' || !uuid.test(data.taskId) || (id && data.taskId !== id)
    || !uuid.test(data.reportId) || (reportId && data.reportId !== reportId) || data.year !== reportYear || data.agent !== agent || !Number.isSafeInteger(data.tokenVersion)
    || data.tokenVersion < 1 || typeof data.expiresAt !== 'string' || !Number.isFinite(Date.parse(data.expiresAt))
    || (change && data.tokenVersion !== version! + 1)) throw new Error('INVALID_TASK')
  // Only creation and explicit reissue can deliver a credential. Status and
  // reuse responses are metadata, even if they contain a plausible token.
  const created = !id && data.reused === false
  const issued = created || change === 'reissue'
  if (response.status !== (created ? 201 : 200)
    || (!id && typeof data.reused !== 'boolean')
    || (created && data.tokenVersion !== 1)
    || (issued ? data.status !== 'awaiting_upload' || typeof data.submissionToken !== 'string' : 'submissionToken' in data)
    || (change === 'cancel' && data.cancelled !== true)) throw new Error('INVALID_TASK_RESPONSE')
  return data
}

// Private tickets live only in this component's scope. Never put them in the Nuxt payload.
export function usePromptTask(agent: Ref<Product | undefined>, owner: Ref<string | null | undefined>) {
  const text = shallowRef('')
  const busy = ref(false)
  const notice = ref('')
  const decision = shallowRef<Decision>()
  const known = shallowRef<{ id: string, version: number }>()
  let target: string | undefined
  let heldTicket: PromptTicket | undefined
  let expires = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let operation: AbortController | undefined

  function clearText() {
    clearTimeout(timer)
    text.value = ''
    heldTicket = undefined
    expires = 0
  }

  function reset() {
    target = undefined
    operation?.abort()
    operation = undefined
    busy.value = false
    known.value = undefined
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
    const canCancel = task.canCancel === true
    if (task.status === 'queued' || task.status === 'processing') {
      const stalled = canCancel && task.recoverable === true
      return { description: stalled
        ? 'This task is taking longer than usual. You can wait or cancel it before starting over.'
        : 'Your report is already in progress. Please check again later.', canCancel: stalled }
    }
    if (task.status !== 'awaiting_upload' && task.status !== 'expired') throw new Error('INVALID_STATUS')
    const reason = task.status === 'expired' ? 'The previous credential expired.' : 'You already have a pending task.'
    return { action: 'reissue', canCancel, description: reason + ' Reissuing disables the previous prompt.'
      + (canCancel && task.recoverable ? ' Only the original data can be retried. Cancel this task to start over with different data.' : '') }
  }

  async function prepare(action: 'check' | 'create' | 'reissue' | 'cancel' = 'check', workflow: 'full' | 'upload' = 'full') {
    if (!owner.value || busy.value) return
    if (action === 'cancel' ? !decision.value?.canCancel : action !== 'check' && action !== decision.value?.action) return
    const source = agent.value
    if (!isProduct(source)) return
    const controller = new AbortController()
    operation = controller
    const { signal } = controller
    busy.value = true
    notice.value = ''
    try {
      const change = action === 'reissue' || action === 'cancel' ? action : undefined
      if (change && !known.value) throw new Error('NO_TASK')
      const id = action === 'create' ? undefined : known.value?.id
      if (action === 'create' && !target) throw new Error('NO_REPORT')
      let task = await request(source, signal, id, change, known.value?.version, target)
      signal.throwIfAborted()
      if (!id && task.reused === false) {
        track(target ? 'report_regenerate' : 'report_create', {
          ...promptParams(source, workflow), report_type: 'private', result: 'success',
        })
      }
      target = task.reportId
      if (change === 'cancel') {
        if (task.status !== 'expired') throw new Error('CANCEL_UNCONFIRMED')
        clearText()
        known.value = undefined
        decision.value = { description: 'Task cancelled. Your saved report is unchanged.', action: 'create' }
        return
      }
      if (!id && task.reused === true) {
        task = await request(source, signal, task.taskId, undefined, undefined, target)
        signal.throwIfAborted()
      }
      observeTask(task.taskId, task.status, source, 'homepage')
      const same = known.value?.id === task.taskId && known.value.version === task.tokenVersion
      known.value = { id: task.taskId, version: task.tokenVersion }
      decision.value = undefined
      // The deadline may have passed while the status request was in flight.
      notice.value = ''
      if (task.status === 'awaiting_upload' && same && heldTicket && expires > Date.now() && expires === Date.parse(task.expiresAt)) {
        text.value = createTaskPrompt(source, heldTicket, workflow, globalThis.location?.origin)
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
      const ticket = { ...task, submissionToken: task.submissionToken }
      const prompt = createTaskPrompt(source, ticket, workflow, globalThis.location?.origin)
      expires = Date.parse(task.expiresAt)
      timer = setTimeout(checkExpiry, expires - Date.now() + 1)
      heldTicket = ticket
      text.value = prompt
      return prompt
    }
    catch (error) {
      if (signal.aborted) return
      // Hide an unverified prompt. A temporary read failure need not force
      // rotation if a later GET confirms the same unexpired generation.
      if (error instanceof TemporaryError && action === 'check') text.value = ''
      else clearText()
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

  // Resume only through a fresh owner GET. Never turn a failed lookup into a create.
  function restore(id: string) {
    if (!owner.value || busy.value || !uuid.test(id)) return
    reset()
    known.value = { id, version: 0 }
    return prepare('check')
  }

  function selectReport(reportId?: string) {
    reset()
    target = reportId
  }

  return { selectReport, text, busy, notice, decision, prepare, restore, reset, checkExpiry, taskId: () => known.value?.id }
}
