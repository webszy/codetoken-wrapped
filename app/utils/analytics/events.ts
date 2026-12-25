import { isProduct, type Product } from '../../../shared/wrapped/products.ts'
import { reportYear } from '../../constants/prompt.ts'

const events = [
  'select_agent', 'select_year', 'open_prompt_dialog', 'copy_prompt', 'copy_prompt_failed',
  'official_demo_click', 'open_report_management', 'sign_in_click', 'login', 'logout',
  'report_create', 'report_regenerate', 'report_ready_view', 'report_generation_failed',
  'report_view', 'envelope_open', 'report_page_view', 'report_read_complete',
  'report_download', 'report_download_failed', 'letter_view', 'letter_publish', 'letter_unpublish',
  'share_enabled', 'share_link_copied', 'share_disabled', 'report_like', 'report_unlike',
] as const
type EventName = typeof events[number]
const workflows = { collect: 'collect_only', full: 'full_workflow', upload: 'upload_only' } as const
interface Parameters {
  agent?: Product | 'legacy' | 'all'
  workflow_mode?: typeof workflows[keyof typeof workflows]
  auth_state?: 'signed_in' | 'anonymous'
  entry_point?: 'homepage' | 'management' | 'reader' | 'envelope'
  report_type?: 'private' | 'public' | 'demo'
  report_year?: number
  page_number?: number
  result?: 'success' | 'failure'
  error_category?: 'clipboard' | 'preparation' | 'export' | 'network' | 'generation'
}
type Send = (event: EventName, params: Parameters) => void
let send: Send | undefined

export function connectAnalytics(sink?: Send) {
  send = sink
}

// Construct a fresh record even for typed callers. No arbitrary keys or free text.
export function track(event: EventName, input: Parameters = {}) {
  try {
    if (!send || !events.includes(event)) return
    const params: Parameters = {}
    if (isProduct(input.agent)) params.agent = input.agent
    if (input.report_year === reportYear) params.report_year = reportYear
    if (input.page_number && Number.isSafeInteger(input.page_number) && input.page_number > 0 && input.page_number <= 100) params.page_number = input.page_number
    if (input.workflow_mode && Object.values(workflows).includes(input.workflow_mode)) params.workflow_mode = input.workflow_mode
    if (input.auth_state === 'signed_in' || input.auth_state === 'anonymous') params.auth_state = input.auth_state
    if (input.result === 'success' || input.result === 'failure') params.result = input.result
    if (input.report_type && ['private', 'public', 'demo'].includes(input.report_type)) params.report_type = input.report_type
    if (input.entry_point && ['homepage', 'management', 'reader', 'envelope'].includes(input.entry_point)) params.entry_point = input.entry_point
    if (input.error_category && ['clipboard', 'preparation', 'export', 'network', 'generation'].includes(input.error_category)) params.error_category = input.error_category
    send(event, params)
  }
  catch { /* Analytics must never change the outcome of an action. */ }
}

export function promptParams(agent: Product | undefined, mode: keyof typeof workflows) {
  return {
    agent, report_year: reportYear, workflow_mode: workflows[mode],
    auth_state: mode === 'collect' ? 'anonymous' : 'signed_in',
  } as const
}

export function managementParams(agent: Product | 'legacy') {
  return { agent, report_year: reportYear, entry_point: 'management', auth_state: 'signed_in' } as const
}

// The task key stays local. Only a digest is used for tab-local deduplication on reload.
const observed = new Set<string>()
export function observeTask(id: string, status: string, agent: unknown, entry: 'homepage' | 'management' | 'envelope') {
  if (!send || (status !== 'ready' && status !== 'failed')) return
  const key = status + ':' + id
  if (observed.has(key)) return
  observed.add(key)
  const sink = send
  const emit = () => {
    if (sink !== send) return
    const ready = status === 'ready'
    track(ready ? 'report_ready_view' : 'report_generation_failed', {
      agent: isProduct(agent) ? agent : undefined, report_type: 'private', report_year: reportYear,
      auth_state: 'signed_in', entry_point: entry, result: ready ? 'success' : 'failure',
      error_category: ready ? undefined : 'generation',
    })
  }
  try {
    void crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)).then((bytes) => {
      if (sink !== send) return
      const marker = 'wrapped:ga:task:' + btoa(String.fromCharCode(...new Uint8Array(bytes)))
      if (sessionStorage.getItem(marker)) return
      sessionStorage.setItem(marker, '1')
      emit()
    }).catch(emit)
  }
  catch { emit() }
}
