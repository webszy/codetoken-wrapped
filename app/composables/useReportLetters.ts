import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { letterProducts, type LetterProduct } from '../constants/letter-prompt.ts'
import type { CompanionLetter } from '../utils/report/companions.ts'
import type { LetterData } from '../utils/report/letter-data.ts'
import { writePrompt } from '../utils/prompt-clipboard.ts'
import { pollDelay, retryDelay, type ReportKey } from './useEnvelopeTask.ts'
import { parseSlot, useLetterPrompt, type Slot } from './useLetterPrompt.ts'

type Report = Pick<LetterData, 'year' | 'through' | 'companions'>
interface Owner {
  key: ReportKey
  visible: Readonly<Ref<boolean>>
  readOnly?: Readonly<Ref<boolean>>
  recheck: (status?: number) => void
}
type Action = 'create' | 'reissue' | 'replace'
type Row = Slot & { expiresAt?: string | null, letter?: { language: string | null, retrospective: string | null, outlook: string | null } | null }

function sentence(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && [...value].length <= 200
}

// The reader gets immutable content. Only the separate metadata projection can
// be used to request a credential, never the contents of another author's letter.
export function readLetters(data: {
  reportId: string, version: number, year: number, slots: Row[], expected: number
}, key: ReportKey, report: Report) {
  if (data?.reportId !== key.reportId || data.version !== key.version || data.year !== report.year
    || !Array.isArray(data.slots) || data.slots.length !== data.expected || data.slots.length > letterProducts.length
    || 'submissionToken' in data) throw new Error('INVALID_COLLECTION')
  const rows = new Map<LetterProduct, Row>()
  for (const row of data.slots) {
    if (!report.companions.includes(row.agent) || rows.has(row.agent) || 'submissionToken' in row) {
      throw new Error('INVALID_AUTHOR')
    }
    rows.set(row.agent, row)
  }
  const slots: Slot[] = []
  const letters: CompanionLetter[] = []
  let pending = false
  for (const agent of letterProducts) {
    const row = rows.get(agent)
    if (!row) continue
    const slot = parseSlot(row)
    slots.push(slot)
    if (slot.status !== 'received') {
      if (slot.taskId && (slot.status === 'awaiting_letter'
        ? !row.expiresAt || Date.parse(row.expiresAt) > Date.now()
        : !slot.recoverable && ['queued', 'processing'].includes(slot.status))) pending = true
      continue
    }
    const body = row.letter
    if (!body || !sentence(body.retrospective) || !sentence(body.outlook)
      || typeof body.language !== 'string' || !/^[a-z]{2,3}(?:-[a-z]{4})?(?:-[a-z]{2}|-\d{3})?$/i.test(body.language)) continue
    letters.push({ agent, language: body.language, date: report.through, message: body.retrospective + '\n' + body.outlook })
  }
  return { scope: { reportId: key.reportId, version: key.version, slots }, letters, pending }
}

export function useReportLetters(owner: Owner, report: Report, collecting: Readonly<Ref<boolean>>) {
  const { key, visible } = owner
  const latest = shallowRef<ReturnType<typeof readLetters>>()
  const archived = ref(false)
  const readOnly = computed(() => archived.value || !!owner.readOnly?.value)
  const loading = ref(false)
  const error = ref('')
  const prompt = useLetterPrompt(ref(key.reportId))
  const copying = ref<LetterProduct>()
  const copied = ref<LetterProduct>()
  const manual = ref<LetterProduct>()
  let generation = 0
  let copiedVersion: number | undefined
  let active: AbortController | undefined
  let reading: Promise<boolean> | undefined
  let resumeRead = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let attempts = 0
  let retryAt = 0
  let disposed = false

  function cancel() {
    clearTimeout(timer)
    active?.abort()
    active = undefined
    reading = undefined
    loading.value = false
  }

  function schedule(delay: number) {
    clearTimeout(timer)
    if (collecting.value && visible.value && !disposed) {
      timer = setTimeout(() => void refresh(), Math.min(delay, 2147483647))
    }
  }

  function refresh(): Promise<boolean> {
    if (reading) return reading
    if (!report.companions.length) return Promise.resolve(true)
    if (disposed || !visible.value || copying.value) return Promise.resolve(false)
    clearTimeout(timer)
    if (retryAt > Date.now()) {
      schedule(retryAt - Date.now())
      return Promise.resolve(false)
    }
    reading = load()
    return reading
  }

  async function load() {
    const controller = new AbortController()
    active = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    loading.value = true
    let repeat = false
    try {
      const read = () => fetch('/api/reports/' + key.reportId + '/letters', {
        headers: { 'X-Report-Task': key.taskId, 'X-Report-Version': String(key.version) },
        method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
      })
      const locks = globalThis.window?.navigator.locks
      const response = locks ? await locks.request('wrapped:letters:' + key.reportId, { signal }, read) : await read()
      signal.throwIfAborted()
      if (response.status === 429 || response.status === 503) {
        const wait = retryDelay(response.headers.get('Retry-After')) || (response.status === 429 ? 60000 : 0)
        retryAt = Date.now() + wait
      }
      if ([401, 403, 404].includes(response.status)) {
        error.value = 'Checking access to this report.'
        owner.recheck(response.status)
        return false
      }
      if (response.status !== 200) throw new Error()
      const result = await response.json()
      signal.throwIfAborted()
      if (result?.success !== true) throw new Error()
      if (result.data?.version !== key.version || result.data?.reportId !== key.reportId) {
        error.value = 'Checking the current report version.'
        owner.recheck()
        return false
      }
      const next = readLetters(result.data, key, report)
      if (result.data.isCurrent === false || result.data.readOnly === true) archived.value = true
      latest.value = next
      error.value = ''
      repeat = !readOnly.value && next.pending
      const held = manual.value ?? copied.value
      if (held && !next.scope.slots.some(slot => slot.agent === held
        && slot.status === 'awaiting_letter' && slot.tokenVersion === copiedVersion)) forget()
      return true
    }
    catch {
      if (!controller.signal.aborted) {
        error.value = 'Could not refresh letters. Your report is still available.'
        repeat = true
      }
      return false
    }
    finally {
      if (active === controller) {
        active = undefined
        reading = undefined
        loading.value = false
        if (repeat) schedule(Math.max(retryAt - Date.now(), pollDelay(++attempts)))
      }
    }
  }

  async function copy(agent: LetterProduct, action: Action) {
    const scope = latest.value?.scope
    const slot = scope?.slots.find(item => item.agent === agent)
    if (readOnly.value || !scope || !slot || slot.status === 'received' || !visible.value || !collecting.value
      || copying.value || loading.value || error.value || disposed) return
    const request = ++generation
    prompt.checkExpiry()
    const reuse = action === 'reissue' && (copied.value === agent || manual.value === agent) && prompt.text.value
    clearTimeout(timer)
    copied.value = manual.value = undefined
    copying.value = agent
    prompt.current.value = scope
    const written = await writePrompt(async () => {
      const text = reuse || await prompt.prepare(slot, action)
      if (request === generation && text && text === prompt.text.value) return text
    }).catch(() => false)
    if (request !== generation) return
    copying.value = undefined
    if (prompt.text.value) {
      if (!reuse) copiedVersion = (slot.tokenVersion ?? 0) + 1
      if (written) copied.value = agent
      else manual.value = agent
    }
    void refresh()
  }

  function forget() {
    generation++
    prompt.reset()
    copiedVersion = undefined
    copying.value = copied.value = manual.value = undefined
  }

  watch(readOnly, (locked) => {
    if (!locked) return
    clearTimeout(timer)
    forget()
  }, { flush: 'sync' })
  watch(collecting, (open) => {
    attempts = 0
    if (open) void refresh()
    else {
      resumeRead = false
      cancel()
      forget()
    }
  }, { flush: 'sync' })
  watch(visible, (shown) => {
    if (!shown) {
      resumeRead = !!active
      cancel()
    }
    else if (collecting.value || resumeRead) {
      resumeRead = false
      prompt.checkExpiry()
      void refresh()
    }
  }, { flush: 'sync' })
  onScopeDispose(() => {
    disposed = true
    cancel()
    forget()
    latest.value = undefined
  })
  function retry() {
    prompt.notice.value = ''
    void refresh()
  }

  const initial = refresh()
  return { initial, retry, readOnly, latest, loading, error, refresh, copying, copied, manual, copy, text: prompt.text, notice: prompt.notice }
}
