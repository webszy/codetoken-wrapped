import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'

interface ReportLink {
  path: string
  isPublic: boolean
  views: number
  likes: number
}

type Notify = (title: string, error?: boolean) => void

// Proposed owner contract in docs/home-report-link.md. Never fall back to the demo.
async function requestLink(isPublic?: boolean): Promise<ReportLink | null> {
  const options = { cache: 'no-store', retry: 0, timeout: 10000 } as const
  const result = await $fetch<{ success: boolean, data: ReportLink | null }>(
    isPublic === undefined ? '/api/reports/me' : '/api/reports/me/sharing',
    isPublic === undefined ? options : { ...options, method: 'POST', body: { isPublic } },
  )
  if (result?.success !== true) throw new Error('Report unavailable')
  const link = result.data
  if (link === null && isPublic === undefined) return null
  if (!link || typeof link.path !== 'string' || !/^\/r\/[\w-]+$/.test(link.path)
    || typeof link.isPublic !== 'boolean' || (isPublic !== undefined && link.isPublic !== isPublic)
    || !Number.isSafeInteger(link.views) || link.views < 0
    || !Number.isSafeInteger(link.likes) || link.likes < 0) {
    throw new Error('Invalid report link response')
  }
  return link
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

export function useReportLink(owner: Ref<string | undefined>, notify: Notify) {
  const report = shallowRef<ReportLink | null>(null)
  const open = ref(false)
  const status = ref<'loading' | 'ready' | 'error'>('loading')
  const pending = ref<'share' | 'stop'>()
  // Invalidate outstanding reads on reopen, account switch or unmount.
  let revision = 0

  async function refresh() {
    if (!owner.value || pending.value) return
    const current = ++revision
    status.value = 'loading'
    try {
      const result = await requestLink()
      if (current !== revision) return
      report.value = result
      status.value = 'ready'
      if (!result) open.value = false
    }
    catch {
      if (current !== revision) return
      status.value = 'error'
      if (!report.value) notify('Could not load your report link', true)
    }
  }

  watch(owner, () => {
    revision++
    report.value = null
    open.value = false
    pending.value = undefined
    void refresh()
  }, { immediate: true, flush: 'sync' })

  watch(open, (expanded) => {
    if (expanded) void refresh()
  }, { flush: 'sync' })

  onScopeDispose(() => { revision++ })

  async function changeSharing(share: boolean) {
    const link = report.value
    if (!link || pending.value || status.value !== 'ready' || (!share && !link.isPublic)) return
    pending.value = share ? 'share' : 'stop'
    const current = revision

    const update = async () => {
      const result = await requestLink(share)
      if (!result || result.path !== link.path || current !== revision) throw new Error('Report changed')
      report.value = result
      return new URL(result.path, location.origin).href
    }

    try {
      if (!share) {
        await update()
      }
      else if (link.isPublic) {
        await navigator.clipboard.writeText(new URL(link.path, location.origin).href)
      }
      else {
        const published = update()
        // Wait for the server even if clipboard permission is denied immediately.
        const [server, clipboard] = await Promise.allSettled([published, copyAfterPublish(published)])
        if (server.status === 'rejected' || clipboard.status === 'rejected') throw new Error('Share failed')
      }
      if (current !== revision) return
      open.value = false
      notify(share ? 'Link copied' : 'Sharing stopped')
    }
    catch {
      if (current !== revision) return
      if (share && report.value?.isPublic) notify('Report is public. Could not copy link.', true)
      else notify(share ? 'Could not share report' : 'Could not stop sharing', true)
    }
    finally {
      if (current === revision) pending.value = undefined
    }
  }

  return { report, open, status, pending, refresh, changeSharing }
}
