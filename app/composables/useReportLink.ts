import { managementParams, track } from '../utils/analytics/events.ts'
import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { isShareId, shareLink } from '../../shared/wrapped/sharing.ts'
import type { Product } from '../../shared/wrapped/products.ts'
import type { Overview } from './useReportAccess.ts'

interface Letter {
  id: string
  agent: Product
  language: string
  retrospective: string
  outlook: string
  digest: string
  isPublic: boolean
}

type Notify = (title: string, error?: boolean) => void

export function useSharingNotice(): Notify {
  const toast = useToast()
  return (title, error) => {
    toast.add({
      title, duration: error ? 4500 : 2000, close: false, progress: false,
      color: error ? 'error' : 'secondary', icon: error ? 'i-lucide-circle-alert' : 'i-lucide-check',
      class: 'dark bg-neutral-950/90 ring-secondary-200/20 backdrop-blur-xl rounded-2xl shadow-sm',
    })
  }
}

// WebKit requires clipboard.write during the click, even when publication is asynchronous.
async function copyAfterPublish(published: Promise<string>) {
  const clipboard = navigator.clipboard
  if (typeof ClipboardItem !== 'undefined' && clipboard?.write) {
    const data = published.then(url => new Blob([url], { type: 'text/plain' }))
    const write = async () => clipboard.write([new ClipboardItem({ 'text/plain': data })])
    await Promise.all([data, write()])
  }
  else {
    const url = await published
    await clipboard.writeText(url)
  }
}

export function useReportLink(reports: Ref<Overview[]>, notify: Notify) {
  const review = shallowRef<{ reportId: string, status: 'loading' | 'ready' | 'empty', letters: Letter[] }>()
  const pending = ref(false)
  let active: AbortController | undefined

  function clear() {
    active?.abort()
    active = undefined
    pending.value = false
    review.value = undefined
  }

  // The overview is replaced when the dialog closes, refreshes or changes owner.
  watch(reports, clear, { flush: 'sync' })
  onScopeDispose(clear)

  async function run(report: Overview, operation: (signal: AbortSignal) => Promise<void>) {
    if (pending.value || !reports.value.includes(report) || !report.current || report.deleting || report.agent === 'legacy') return
    const controller = new AbortController()
    active = controller
    pending.value = true
    try {
      await operation(controller.signal)
    }
    catch {
      if (!controller.signal.aborted) {
        review.value = undefined
        notify('Could not verify sharing. Refresh your reports and try again.', true)
      }
    }
    finally {
      if (active === controller) {
        active = undefined
        pending.value = false
      }
    }
  }

  async function request(report: Overview, signal: AbortSignal, body?: unknown) {
    const response = await fetch('/api/reports/' + report.reportId + '/sharing', {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    })
    const result = await response.json()
    signal.throwIfAborted()
    if (!response.ok || !result?.success || !result.data) throw new Error()
    return result.data
  }

  function changeSharing(report: Overview, share: boolean) {
    return run(report, async (signal) => {
      const url = shareLink(report.shareId).shareUrl
      if (!isShareId(report.shareId) || url !== report.shareUrl) throw new Error()
      const update = async () => {
        const data = await request(report, signal, { isPublic: share, version: report.current!.version })
        if (data.shareId !== report.shareId || data.shareUrl !== url || data.isPublic !== share) throw new Error()
        if (report.isPublic !== share) track(share ? 'share_enabled' : 'share_disabled', managementParams(report.agent))
        return url
      }
      let copied = false
      if (share) {
        const published = report.isPublic ? Promise.resolve(url) : update()
        const [server, clipboard] = await Promise.allSettled([published, copyAfterPublish(published)])
        if (server.status !== 'fulfilled') throw new Error()
        copied = clipboard.status === 'fulfilled'
      }
      else await update()
      signal.throwIfAborted()
      reports.value = reports.value.map(r => r === report ? { ...r, isPublic: share } : r)
      if (!share) notify('Sharing stopped.')
      else if (copied) {
        track('share_link_copied', managementParams(report.agent))
        notify('Link copied!')
      }
      else notify('Report is public. Select the link to copy it manually.', true)
    })
  }

  function reviewLetters(report: Overview) {
    return run(report, async (signal) => {
      if (review.value?.reportId === report.reportId) {
        review.value = undefined
        return
      }
      review.value = { reportId: report.reportId, status: 'loading', letters: [] }
      const data = await request(report, signal)
      if (data.version !== report.current!.version || !Array.isArray(data.letters)
        || data.letters.some((l: Letter) => l.agent !== report.agent || typeof l.isPublic !== 'boolean')) throw new Error()
      review.value = { reportId: report.reportId, status: data.letters.length ? 'ready' : 'empty', letters: data.letters }
    })
  }

  function changeLetter(report: Overview, item: Letter) {
    return run(report, async (signal) => {
      const current = review.value
      if (!current || current.reportId !== report.reportId || !current.letters.includes(item)) return
      const letter = { id: item.id, version: report.current!.version, digest: item.digest, isPublic: !item.isPublic }
      const data = await request(report, signal, { letter })
      if (data.letter?.id !== letter.id || data.letter.version !== letter.version || data.letter.isPublic !== letter.isPublic) throw new Error()
      review.value = { ...current, letters: current.letters.map(l => l === item ? { ...l, isPublic: letter.isPublic } : l) }
      track(letter.isPublic ? 'letter_publish' : 'letter_unpublish', managementParams(item.agent))
      notify(letter.isPublic ? 'Letter published' : 'Letter made private')
    })
  }

  return { pending, review, changeSharing, reviewLetters, changeLetter }
}
