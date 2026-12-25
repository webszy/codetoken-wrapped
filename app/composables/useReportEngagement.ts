import { rememberVisit, visitChannel } from '../utils/report/distribution.ts'
import { track } from '../utils/analytics/events.ts'
import { shareLink, type Engagement } from '../../shared/wrapped/sharing'

export function useReportEngagement(target: string) {
  const notify = useSharingNotice()
  const state = reactive({ data: undefined as Engagement | undefined, busy: false, failed: false, unavailable: false })
  const lifetime = new AbortController()
  let started = false
  const visible = () => document.visibilityState === 'visible' && !('prerendering' in document && document.prerendering)

  async function request(action: 'engagement' | 'view' | 'like', liked?: boolean) {
    const response = await fetch('/api/reports/public/' + target + '/' + action, {
      credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error', referrerPolicy: 'origin',
      signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)]),
      ...(action === 'engagement' ? {} : {
        method: action === 'view' ? 'POST' : 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(action === 'view' && { 'X-Wrapped-Channel': visitChannel(new URL(location.href), document.referrer) }),
        },
        body: JSON.stringify({ liked }),
      }),
    })
    state.unavailable = response.status === 404
    if (!response.ok) throw new Error()
    const { success, data } = await response.json()
    lifetime.signal.throwIfAborted()
    if (!success || typeof data?.liked !== 'boolean'
      || ![data.views, data.likes].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error()
    state.data = data
    if (action === 'view' && response.headers.get('X-Wrapped-Visit') === '1') rememberVisit(target)
    return response.headers.get('X-Wrapped-Record-View') === '1'
  }

  async function update(like = false) {
    if (!started || state.busy || !visible()) return
    state.busy = true
    state.failed = false
    try {
      // On a failed initial read the button still shows an empty heart.
      // Retrying that click must never cancel a previously stored like.
      const desired = !state.data?.liked
      if (!like || !state.data) {
        // The next tab should see both the first Set-Cookie and today's
        // recorded visit. The database also enforces uniqueness without locks.
        const visit = async () => {
          if (visible() && await request('engagement') && visible()) await request('view')
        }
        if (navigator.locks) await navigator.locks.request('wrapped:visitor', { signal: lifetime.signal }, visit)
        else await visit()
      }
      if (like && state.data && state.data.liked !== desired) {
        await request('like', desired)
        if (state.data.liked === desired) track(desired ? 'report_like' : 'report_unlike', { entry_point: 'reader' })
      }
    }
    catch {
      state.failed = true
    }
    finally {
      state.busy = false
    }
  }

  function ready() {
    if (started || !import.meta.client || lifetime.signal.aborted) return
    started = true
    document.addEventListener('visibilitychange', () => void update(), { signal: lifetime.signal })
    void update()
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(shareLink(target).shareUrl)
      track('share_link_copied', { entry_point: 'reader' })
      notify('Link copied!')
    }
    catch {
      notify('Could not copy the link. Please try again.', true)
    }
  }

  onScopeDispose(() => lifetime.abort())
  return { state, ready, like: () => update(true), share }
}
