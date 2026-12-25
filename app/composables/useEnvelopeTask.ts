import { observeTask } from '../utils/analytics/events.ts'
import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { isPolling, joinEnvelopePoll, openChannel } from '../utils/envelope-poll.ts'
import { reportYear } from '../constants/prompt.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const validId = (id: unknown): id is string => typeof id === 'string' && uuid.test(id)
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0

export const openLetterHint = 'Tap the wax seal to open'

// These are presentation states only. A receipt, elapsed time or asset load never grants access.
const hints = {
  missing: 'Start a task on the home page first.',
  checking: 'Checking your letter’s status…',
  awaiting_upload: 'Waiting for your annual stats…',
  reserved: 'Waiting for the original upload to retry…',
  queued: 'Your letter is in the queue…',
  processing: 'Preparing your letter…',
  recoverable: 'Still waiting. You can resume from the home page.',
  expired: 'Your token expired. Get a new one on the home page.',
  closed: 'This task is closed. Return to the home page.',
  failed: 'Couldn’t create your report. Try again from the home page.',
  superseded: 'A newer report is available.',
  signedOut: 'Sign in again on the home page.',
  unavailable: 'Task unavailable. Return to the home page.',
  limited: 'Too many requests. Retrying shortly…',
  retry: 'Can’t check your letter right now. Retrying…',
  ready: openLetterHint,
}
type State = keyof typeof hints

export function envelopeState(input: unknown, taskId: string): State {
  if (!input || typeof input !== 'object') return 'retry'
  const task = input as Record<string, unknown>
  if (!validId(taskId) || task.taskId !== taskId || task.year !== reportYear || !validId(task.reportId)
    || typeof task.isCurrent !== 'boolean' || typeof task.canCancel !== 'boolean' || typeof task.recoverable !== 'boolean'
    || 'submissionToken' in task) return 'retry'
  switch (task.status) {
    case 'ready':
      if (!positive(task.version)) return 'retry'
      return task.isCurrent ? 'ready' : 'superseded'
    case 'awaiting_upload': return task.recoverable ? 'reserved' : 'awaiting_upload'
    case 'queued':
    case 'processing': return task.canCancel && task.recoverable ? 'recoverable' : task.status
    case 'expired': return task.canCancel ? 'expired' : 'closed'
    case 'failed': return 'failed'
    default: return 'retry'
  }
}

export function pollDelay(attempts: number, random = Math.random()) {
  const interval = attempts <= 6 ? 5000 : attempts <= 14 ? 15000 : 30000
  return Math.round(interval * (0.9 + random * 0.2))
}

export function retryDelay(header: string | null) {
  if (!header) return 0
  const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()
  return Number.isFinite(delay) ? Math.max(0, delay) : 0
}

export interface ReportKey {
  taskId: string
  reportId: string
  version: number
  saved?: boolean
}

// Only mount this controller on a personal envelope. Identity is local to the tab,
// never sent as a query parameter. The owner endpoint uses the same-origin session.
export function useEnvelopeTask(
  taskId: Readonly<Ref<string>>,
  session: Readonly<Ref<string | null | undefined>>,
  visible: Readonly<Ref<boolean>>,
  onLock: () => void,
  requestedVersion?: number,
  account?: Readonly<Ref<string | null | undefined>>,
) {
  const state = ref<State>('checking')
  const hint = computed(() => hints[state.value])
  let poll: ReturnType<typeof joinEnvelopePoll> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let active: AbortController | undefined
  let attempts = 0
  let retryAt = 0
  let stopped = false
  let observedReportId: string | undefined
  let opened = false
  // Replay closes the envelope but keeps this viewing session bound to its book.
  let pinned = false
  const confirmed = shallowRef<ReportKey>()
  const readOnly = ref(false)
  const reconnecting = ref(false)

  function lock() {
    reconnecting.value = false
    opened = false
    pinned = false
    confirmed.value = undefined
    readOnly.value = false
    onLock()
  }

  function leavePoll() {
    poll?.close()
    poll = undefined
  }

  function cancel() {
    leavePoll()
    clearTimeout(timer)
    active?.abort()
    active = undefined
  }

  function schedule(delay: number) {
    clearTimeout(timer)
    timer = setTimeout(() => void check(), Math.min(delay, 2147483647))
  }

  async function check(open?: () => void) {
    const id = taskId.value
    if (stopped || active || !visible.value || !session.value || (account && !account.value) || !validId(id)) return
    if (retryAt > Date.now()) {
      state.value = 'limited'
      schedule(retryAt - Date.now())
      return
    }
    clearTimeout(timer)
    const controller = new AbortController()
    active = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    let agent: unknown
    let next: State = 'retry'
    let delay = pollDelay(++attempts)
    let notBefore = 0
    let current: ReportKey | undefined
    let transient = false
    let historical = false
    let resultReadOnly = false
    try {
      const response = await fetch('/api/report-tasks/' + id, {
        method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
      })
      const result = response.status === 200 ? await response.json() : undefined
      if (response.status === 401) next = 'signedOut'
      else if ([400, 403, 404].includes(response.status)) next = 'unavailable'
      else if (response.status === 200) {
        if (result?.success === true) {
          next = envelopeState(result.data, id)
          agent = result.data?.agent
          if (validId(result.data?.reportId)) observedReportId = result.data.reportId
          const prior = confirmed.value
          // An explicit saved view or a previously opened book may stay on a
          // superseded task. A pending task link still requires a current result.
          if (next === 'ready' || next === 'superseded') {
            const { reportId, version } = result.data
            resultReadOnly = result.data.readOnly === true
            historical = next === 'superseded'
            if (requestedVersion !== undefined && requestedVersion !== version) next = 'unavailable'
            else if (prior && (prior.reportId !== reportId || prior.version !== version)) next = 'superseded'
            else if (!historical || requestedVersion !== undefined || (prior && pinned)) {
              next = 'ready'
              current = prior ?? { taskId: id, reportId, version, saved: true }
            }
          }
          else if (requestedVersion !== undefined && next !== 'retry') next = 'unavailable'
        }
      }
      else if ([429, 500, 502, 503, 504].includes(response.status)) {
        transient = true
        const wait = retryDelay(response.headers.get('Retry-After'))
        if (response.status === 429) next = 'limited'
        if (wait || response.status === 429) {
          delay = Math.max(delay, wait || 60000) + Math.round(Math.random() * 1000)
          notBefore = Date.now() + delay
        }
      }
    }
    catch (error) {
      // A malformed successful response is not evidence of a network failure.
      transient = !(error instanceof SyntaxError)
      next = 'retry'
    }
    if (controller !== active || controller.signal.aborted) return
    active = undefined
    if (signal.aborted) {
      transient = true
      next = 'retry'
    }
    retryAt = notBefore
    state.value = next
    if (requestedVersion === undefined) observeTask(id, next, agent, 'envelope')
    if (!isPolling(next)) {
      poll?.send('recheck')
      leavePoll()
    }
    if (next === 'ready' && current) {
      attempts = 0
      reconnecting.value = false
      readOnly.value = historical || resultReadOnly
      confirmed.value = current
      if (open && !opened) {
        opened = true
        pinned = true
        open()
      }
      return
    }
    // Only preserve an already opened, verified book. Retry/limited never
    // authorize an open. Keep the exact same key so the reader stays mounted.
    if (transient && opened && pinned && confirmed.value) reconnecting.value = true
    else lock()
    if (!isPolling(next)) return
    const owner = account?.value
    if (poll) poll.send({ state: next, retryAt })
    else if (owner && next !== 'retry' && next !== 'limited' && requestedVersion === undefined) {
      // Join only after a successful owner GET. Followers never set confirmed.
      poll = joinEnvelopePoll(owner, id, delay, schedule, (status, deadline) => {
        state.value = status
        retryAt = deadline
        attempts++
      }, () => { if (!active) refresh() })
      return
    }
    schedule(delay)
  }

  function refresh() {
    cancel()
    const id = taskId.value
    if (!validId(id)) state.value = id ? 'unavailable' : 'missing'
    else if (session.value === null) state.value = 'signedOut'
    else state.value = 'checking'
    if (visible.value) void check()
  }

  // A denial on a version or letters endpoint revokes the whole local book,
  // even if another status read is in flight or the network then goes away.
  function recheck(status?: number) {
    if (status === undefined) return refresh()
    cancel()
    state.value = status === 401 ? 'signedOut' : 'unavailable'
    lock()
  }

  watch([taskId, session, () => account?.value], () => {
    observedReportId = undefined
    retryAt = 0
    attempts = 0
    lock()
    refresh()
  }, { immediate: true, flush: 'sync' })
  watch(visible, refresh, { flush: 'sync' })
  const channel = openChannel('wrapped:report-deletion')
  if (channel) channel.onmessage = (event) => {
    if (!observedReportId || event.data !== observedReportId) return
    // Discard immediately, including hidden tabs. Only an owner GET can
    // grant access again, never a broadcast or a failed revalidation.
    lock()
    refresh()
  }
  onScopeDispose(() => {
    channel?.close()
    stopped = true
    cancel()
  })

  // A previously ready task can be superseded in another tab after polling has stopped.
  function tryOpen(play: () => void) {
    if (opened || state.value !== 'ready' || !confirmed.value || active || !visible.value) return
    state.value = 'checking'
    return check(play)
  }

  function replay() {
    opened = false
  }

  return { state, hint, confirmed, readOnly, reconnecting, tryOpen, replay, refresh, recheck }
}
