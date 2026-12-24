// Each tab authenticates independently. Only an already waiting tab joins this lock.
// Never send a task response, owner identifier, report key or unlock decision.
const pollStates = ['awaiting_upload', 'reserved', 'queued', 'processing', 'recoverable', 'limited', 'retry'] as const
type PollState = (typeof pollStates)[number]
export function isPolling(value: unknown): value is PollState {
  return pollStates.some(state => state === value)
}

export function openChannel(name: string) {
  try {
    if (globalThis.window?.BroadcastChannel) return new window.BroadcastChannel(name)
  }
  catch { /* Storage partition or browser policy prevents coordination. */ }
}

export function joinEnvelopePoll(
  owner: string, task: string, delay: number,
  schedule: (delay: number) => void,
  observe: (state: PollState, retryAt: number) => void,
  recheck: () => void,
) {
  const controller = new AbortController()
  const { signal } = controller
  const due = Date.now() + delay
  let channel: BroadcastChannel | undefined
  let leader = false
  let followed = false

  function close() {
    controller.abort()
    channel?.close()
    channel = undefined
  }

  async function elect() {
    const locks = globalThis.window?.navigator?.locks
    if (!locks?.request || !window.BroadcastChannel) return
    const bytes = new TextEncoder().encode(JSON.stringify([owner, task]))
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    if (signal.aborted) return
    const name = 'wrapped:poll:' + Array.from(digest, b => b.toString(16).padStart(2, '0')).join('')
    channel = openChannel(name)
    if (!channel) return
    channel.onmessage = ({ data }) => {
      if (signal.aborted) return
      // The previous holder's final notification can arrive just after handoff.
      if (data === 'recheck') return recheck()
      if (leader || !isPolling(data?.state) || !Number.isSafeInteger(data.retryAt) || data.retryAt < 0) return
      if (data.retryAt && (data.state !== 'limited' && data.state !== 'retry')) return
      followed = true
      observe(data.state, data.retryAt)
    }
    // The lock spans the entire polling loop. A queued waiter inherits it on
    // release, page close or crash, without a heartbeat or persistent lease.
    await locks.request(name, { signal }, () => new Promise<void>((resolve) => {
      if (signal.aborted) return resolve()
      signal.addEventListener('abort', () => resolve(), { once: true })
      leader = true
      schedule(followed ? 0 : Math.max(0, due - Date.now()))
    }))
  }

  function fallback() {
    if (signal.aborted) return
    channel?.close()
    channel = undefined
    leader = true
    schedule(Math.max(0, due - Date.now()))
  }
  void elect().then(fallback, fallback)

  function send(message: 'recheck' | { state: PollState, retryAt: number }) {
    if (!leader || signal.aborted) return
    try { channel?.postMessage(message) }
    catch { close() } // A waiter can take over. This tab continues independently.
  }

  return { close, send }
}
