<script setup lang="ts">
import { promptParams, track } from '~/utils/analytics/events'
import { formatReportNumber, fullReportNumber } from '~/utils/report/format-number'
import { writePrompt } from '~/utils/prompt-clipboard'
import { privateReportPath, taskLabels, useReportAccess, type Attempt, type Overview } from '~/composables/useReportAccess'
import { isProduct, products, type Product } from '../../shared/wrapped/products.ts'
import type { RainAgent } from '~/constants/rain-content'
import { promptLabel, reportYear, skillPath, wrappedOrigin } from '~/constants/prompt'
import { letterNames } from '~/constants/letter-prompt'
import { promptPrivacy } from '~/constants/prompt-privacy'

const props = defineProps<{ prompt: string }>()
const skillSource = wrappedOrigin + skillPath
const resourceButtonClass = 'source-button justify-center rounded-full text-neutral-200 hover:bg-neutral-50/10 hover:text-neutral-50 focus-visible:outline-secondary-200'
const privacyActionClass = 'min-h-11 grow justify-center rounded-full bg-neutral-50 px-2.5 font-semibold text-neutral-950 hover:bg-secondary-100 active:bg-secondary-200 focus-visible:outline-secondary-200 focus-visible:outline-offset-3 sm:px-4'
const privacyModalUi = {
  overlay: 'z-50 overscroll-contain bg-neutral-950/60 backdrop-blur-sm motion-reduce:animate-none!',
  content: 'max-w-[30rem] divide-y-0 rounded-3xl bg-neutral-950/85 bg-linear-to-b from-secondary-200/10 to-transparent ring-neutral-50/15 shadow-2xl backdrop-blur-2xl motion-reduce:animate-none!',
  header: 'p-5 pb-0 max-[360px]:p-4 max-[360px]:pb-0 sm:p-7 sm:pb-0',
  title: 'text-neutral-50 font-medium',
  description: 'mt-2 text-sm text-neutral-300 min-[360px]:text-[0.9375rem] min-[360px]:leading-relaxed',
  close: 'top-3 end-3 size-10 justify-center rounded-full text-neutral-400 hover:bg-neutral-50/10 hover:text-neutral-50 focus-visible:outline-secondary-200',
  body: 'space-y-5 p-5 text-sm text-neutral-300 max-[360px]:space-y-4 max-[360px]:p-4 min-[360px]:text-[0.9375rem] min-[360px]:leading-relaxed sm:px-7 sm:py-6',
  footer: 'flex-col-reverse flex-wrap items-stretch gap-2 px-5 pt-0 pb-5 max-[360px]:px-4 max-[360px]:pb-4 min-[440px]:flex-row min-[440px]:gap-3 sm:px-7 sm:pb-7',
}

const copyConsentUi = {
  ...privacyModalUi,
  header: 'min-h-0 p-4 pb-0 pe-12 sm:p-6 sm:pb-0 sm:pe-14',
  title: 'flex items-center gap-2.5 text-neutral-50',
  body: 'space-y-3 p-4 pb-3 text-sm leading-5 text-neutral-300 sm:px-6 sm:pt-5 sm:pb-4',
  footer: 'flex-wrap gap-2 p-4 pt-0 max-[360px]:gap-1 max-[360px]:[&>button]:text-[13px] sm:p-6 sm:pt-0',
}

const agent = defineModel<Product>('agent')
const development = import.meta.dev
const owner = useState<string | null | undefined>('wrapped-prompt-owner')
const { mode, label, restoreCollections, copyPrompt } = useCollectionPrompt(agent, owner)
const local = computed(() => mode.value === 'collect')
const forceFull = ref(false)
const workflow = computed(() => mode.value === 'upload' && forceFull.value ? 'full' : mode.value)
const { text, busy, decision, notice, prepare, restore, reset, selectReport, checkExpiry, taskId } = usePromptTask(agent, owner)
const reportsOpen = useState('wrapped-reports-open', () => false)
const access = useReportAccess(owner, reportsOpen)
const { reports, history, listing, selected, removing, panelState, refreshFailed } = access
const { pending: sharing, review, changeSharing, reviewLetters, changeLetter } = useReportLink(reports, useSharingNotice())
const refreshing = computed(() => panelState.value === 'refreshing')
const accessState = computed(() => {
  if (panelState.value === 'loading') return 'loading'
  if (panelState.value === 'error') return 'error'
  return 'ready'
})
const deleteTarget = shallowRef<Overview>()
const sourceName = (value: RainAgent) => value === 'all' ? 'All' : letterNames[value]
const reportName = (value: Overview['agent']) => value === 'legacy' ? 'Legacy Wrapped' : letterNames[value] + ' Wrapped'
const rows = computed(() => {
  const types: Overview['agent'][] = [...products]
  if (reports.value.some(r => r.agent === 'legacy')) types.push('legacy')
  return types.map(product => ({ product, report: reports.value.find(r => r.agent === product) }))
})
watch([reportsOpen, owner], () => { deleteTarget.value = undefined })

function confirmDelete() {
  const target = deleteTarget.value
  if (!target) return
  deleteTarget.value = undefined
  if (agent.value === target.agent) {
    reset()
    if (!letterMode.value) resetPrompt()
  }
  if (current.value?.reportId === target.reportId || reportTaskId.value === target.current?.taskId) closeLetters()
  void access.remove(target.reportId)
}

async function manage(selected: Overview['agent'], reportId?: string, attempt?: Attempt) {
  if (!owner.value || busy.value || state.value === 'copying') return
  if (!isProduct(selected)) return
  const account = owner.value
  reportsOpen.value = false
  agent.value = selected
  await nextTick()
  if (owner.value !== account) return
  showConsent('management')
  if (attempt) await restore(attempt.taskId)
  else selectReport(reportId)
}

const envelopeUrl = computed(() => {
  const id = taskId()
  return !development && owner.value && id ? `/report/${reportYear}?task=${id}` : undefined
})
const letters = useLetterPrompt(owner)
const { reportTaskId, current, text: letterText, notice: letterNotice, busy: letterBusy } = letters
const letterMode = ref(false)
const letterCopy = ref<'idle' | 'copying' | 'success' | 'error'>('idle')

function closeLetters() {
  letters.reset()
  letterMode.value = false
  letterCopy.value = 'idle'
  reportTaskId.value = ''
}

function openLetters() {
  letterMode.value = true
  reportTaskId.value = taskId() ?? ''
  if (reportTaskId.value) void letters.load()
}

async function copyLetter(...args: Parameters<typeof letters.prepare> | []) {
  if (!letterMode.value || letterBusy.value || letterCopy.value === 'copying') return
  letterCopy.value = 'copying'
  const written = await writePrompt(async () => {
    letters.checkExpiry()
    const value = args.length ? await letters.prepare(...args) : letterText.value
    if (letterMode.value && value && value === letterText.value) return value
  }).catch(() => false)
  if (letterMode.value) letterCopy.value = !letterText.value ? 'idle' : written ? 'success' : 'error'
}

const displayed = computed(() => {
  if (!agent.value || local.value) return props.prompt
  if (text.value) return text.value
  return mode.value === 'upload'
    ? `Review my existing ${reportYear} ${letterNames[agent.value]} report and optional AI letter together.`
    : promptLabel(agent.value) + ' Review my stats and optional AI letter together.'
})
const cancelling = ref(false)
const isCopyConsent = computed(() => !letterMode.value && !decision.value && !cancelling.value)
const showLetterPrompts = computed(() => !development && owner.value && !cancelling.value)
const confirmLabel = computed(() => {
  if (cancelling.value) return 'Cancel task'
  if (decision.value?.action === 'reissue') return 'Reissue & Copy Prompt'
  if (decision.value?.action === 'create') return 'Start new task & copy'
  return workflow.value === 'upload' ? 'Agree & Copy Upload Prompt' : 'Agree & Copy Prompt'
})
const expanded = ref(false)
const firstLine = computed(() => displayed.value.split('\n', 1)[0])
const content = useTemplateRef('content')
const state = ref<'idle' | 'copying' | 'success' | 'error'>('idle')
const privacyOpen = ref(false)
const sheen = ref(false)
let activeCopy: AbortController | undefined
let resetTimer: ReturnType<typeof setTimeout> | undefined

function moveSheen(event: MouseEvent) {
  const pill = event.currentTarget as HTMLElement
  const box = pill.getBoundingClientRect()
  pill.style.setProperty('--sheen-x', `${event.clientX - box.left}px`)
  pill.style.setProperty('--sheen-y', `${event.clientY - box.top}px`)
  sheen.value = true
}

function resetPrompt() {
  closeLetters()
  privacyOpen.value = false
  cancelling.value = false
  activeCopy?.abort()
  activeCopy = undefined
  clearTimeout(resetTimer)
  state.value = 'idle'
  if (content.value) content.value.scrollTop = 0
}

function togglePrompt() {
  expanded.value = !expanded.value
  if (expanded.value && content.value) content.value.scrollTop = 0
}

function scrollToEnd(element: HTMLElement, signal: AbortSignal) {
  const from = element.scrollTop
  const start = performance.now()
  return new Promise<void>((resolve, reject) => {
    let frame = requestAnimationFrame(step)
    function cancel() {
      cancelAnimationFrame(frame)
      reject(signal.reason)
    }
    function step(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / 480))
      const end = element.scrollHeight - element.clientHeight
      element.scrollTop = from + (end - from) * (1 - Math.cos(Math.PI * progress)) / 2
      if (progress < 1) {
        frame = requestAnimationFrame(step)
        return
      }
      signal.removeEventListener('abort', cancel)
      resolve()
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

function showConsent(entry: 'homepage' | 'management' = 'homepage') {
  if (!isProduct(agent.value) || state.value === 'copying') return
  closeLetters()
  decision.value = undefined
  notice.value = ''
  cancelling.value = false
  forceFull.value = false
  if (!privacyOpen.value) track('open_prompt_dialog', { ...promptParams(agent.value, workflow.value), entry_point: entry })
  privacyOpen.value = true
}

function setPrivacyOpen(open: boolean) {
  if (state.value === 'copying') return
  if (open) showConsent()
  else {
    closeLetters()
    privacyOpen.value = false
  }
}

async function confirmCopy() {
  const element = content.value
  if (!agent.value || !element || !privacyOpen.value || state.value === 'copying') return
  clearTimeout(resetTimer)
  const copy = new AbortController()
  activeCopy = copy
  state.value = 'copying'
  const params = promptParams(agent.value, workflow.value)
  let prepared = false
  try {
    if (cancelling.value) {
      await prepare('cancel')
      cancelling.value = false
      return
    }
    const written = await copyPrompt(props.prompt, requested => prepare(decision.value?.action, requested), async (prompt) => {
      privacyOpen.value = false
      await nextTick()
      if (copy.signal.aborted) return false
      const atEnd = element.scrollHeight - element.clientHeight - element.scrollTop <= 1
      if (expanded.value && !atEnd && typeof ClipboardItem !== 'undefined'
        && typeof navigator.clipboard?.write === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await scrollToEnd(element, copy.signal)
      }
      else if (expanded.value) element.scrollTop = element.scrollHeight
      checkExpiry()
      if (copy.signal.aborted || prompt !== displayed.value) return false
      prepared = true
      return true
    }, copy.signal, forceFull.value)
    if (copy.signal.aborted) return
    if (!prepared || (!local.value && !text.value)) {
      if (!decision.value && notice.value) track('copy_prompt_failed', { ...params, result: 'failure', error_category: 'preparation' })
      return
    }
    if (!written) throw new Error('CLIPBOARD_DENIED')
    state.value = 'success'
    track('copy_prompt', { ...params, result: 'success' })
    resetTimer = setTimeout(() => { state.value = 'idle' }, 2000)
  }
  catch {
    if (!copy.signal.aborted && prepared) {
      state.value = 'error'
      track('copy_prompt_failed', { ...params, result: 'failure', error_category: 'clipboard' })
    }
  }
  finally {
    if (activeCopy === copy) {
      activeCopy = undefined
      if (state.value === 'copying') state.value = 'idle'
    }
  }
}

function discard() {
  reportsOpen.value = false
  resetPrompt()
  reset()
}
watch([agent, owner], resetPrompt, { flush: 'sync' })
watch(text, (value) => {
  if (!value && state.value !== 'copying') state.value = 'idle'
})
onMounted(() => {
  restoreCollections()
  window.addEventListener('pagehide', discard)
  window.addEventListener('focus', checkExpiry)
  window.addEventListener('focus', letters.checkExpiry)
})
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', discard)
  window.removeEventListener('focus', checkExpiry)
  window.removeEventListener('focus', letters.checkExpiry)
  resetPrompt()
})
</script>

<template>
  <div class="prompt-wrapper">
    <div class="prompt-bar" :data-state="state" data-reveal>
      <div class="prompt-glow" aria-hidden="true" />
      <div
        class="prompt-pill"
        :class="{ expanded }"
        :data-sheen="sheen ? 'on' : 'off'"
        @mousemove="moveSheen"
        @mouseleave="sheen = false"
      >
        <div class="prompt-rim" aria-hidden="true" />
        <div class="prompt-sheen" aria-hidden="true" />
        <span v-if="!expanded" class="prompt-preview">{{ firstLine }}</span>
        <span v-else class="prompt-heading" aria-hidden="true">{{ text || local ? 'Full prompt' : 'Prompt preview' }}</span>
        <UButton
          type="button"
          variant="ghost"
          color="neutral"
          class="prompt-toggle rounded-full text-secondary-200 hover:bg-neutral-50/10 hover:text-neutral-50 focus-visible:outline-secondary-200"
          :icon="expanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          :label="expanded ? 'Collapse' : 'Expand'"
          :aria-expanded="expanded"
          aria-controls="wrapped-prompt"
          @click="togglePrompt"
        />
        <div
          id="wrapped-prompt"
          ref="content"
          :inert="!expanded"
          class="prompt-text"
          role="region"
          aria-label="Full prompt"
          tabindex="0"
        >{{ displayed }}</div>
      </div>
    </div>
    <div class="prompt-controls" data-reveal>
      <UButton
        :to="skillSource"
        target="_blank"
        rel="noopener noreferrer"
        color="neutral"
        variant="ghost"
        icon="i-lucide-file-code-2"
        :class="resourceButtonClass"
      >
        View Skill Source
      </UButton>
      <UModal
        :open="privacyOpen"
        :dismissible="state !== 'copying'"
        :close="state !== 'copying'"
        scrollable
        :description="letterMode
          ? 'The selected agent can write one optional, private letter for this version. Approve both sentences before sending them.'
          : undefined"
        :ui="isCopyConsent ? copyConsentUi : privacyModalUi"
        @update:open="setPrivacyOpen"
      >
        <UButton
          type="button"
          class="copy-button"
          :disabled="!agent" :aria-disabled="!agent || state === 'copying'"
          :aria-busy="state === 'copying'"
        >
          <Transition name="copy-icon">
            <UIcon
              :key="state === 'success' ? 'check' : 'copy'"
              :name="state === 'success' ? 'i-lucide-check' : 'i-lucide-copy'"
              class="size-[18px]"
              aria-hidden="true"
            />
          </Transition>
          <span class="copy-label">{{ state === 'success' ? 'Copied' : label }}</span>
        </UButton>

        <template #title>
          <span class="privacy-shield" :class="{ 'consent-shield': isCopyConsent }" aria-hidden="true">
            <UIcon name="i-lucide-shield-check" :class="isCopyConsent ? 'size-5' : 'size-7'" />
          </span>
          <span class="privacy-title">{{ letterMode ? 'Letter Prompts' : 'Your data stays yours.' }}</span>
        </template>
        <template #body>
          <template v-if="letterMode">
            <p>Add a skipped letter to a ready report. Use the task ID from your Report Prompt, never the credential. Give the letter prompt only to the named agent.</p>
            <div v-if="!letterText" class="flex flex-wrap items-end gap-2">
              <UFormField label="Report task ID" class="min-w-0 flex-1">
                <UInput
                  v-model="reportTaskId" autocomplete="off" :maxlength="36" class="w-full" :disabled="letterBusy"
                  @keydown.enter.prevent="letters.load()"
                />
              </UFormField>
              <UButton :disabled="!reportTaskId || letterBusy" @click="letters.load()">Check report</UButton>
            </div>
            <UiAsyncState
              :status="letterBusy ? 'loading' : letterNotice ? 'error' : current?.slots.length === 0 ? 'empty' : 'ready'"
              title="No supported authors for this report"
            >
              <template #loading><p role="status">Checking your letter task…</p></template>
              <template #error><p role="alert">{{ letterNotice }}</p></template>
              <template v-if="current">
                <p>2026 · Version {{ current.reportVersion }}. Each prompt is valid for 30 minutes. Reissuing disables the old prompt. Replacing also discards a pending delivery.</p>
                <div v-for="slot in current.slots" :key="slot.agent" class="flex flex-wrap items-center gap-2">
                  <span class="mr-auto">{{ letterNames[slot.agent] }}</span>
                  <UButton v-if="!slot.taskId" @click="copyLetter(slot, 'create')">Copy letter prompt</UButton>
                  <UButton
                    v-else-if="slot.status === 'awaiting_letter' || slot.status === 'failed'"
                    @click="copyLetter(slot, 'reissue')"
                  >
                    {{ slot.recoverable && slot.status === 'awaiting_letter' ? 'Reissue for original' : 'Reissue & copy' }}
                  </UButton>
                  <span v-else>{{ slot.status }}</span>
                  <UButton
                    v-if="slot.canReplace && slot.recoverable && slot.status !== 'failed'"
                    color="warning" variant="soft" @click="copyLetter(slot, 'replace')"
                  >
                    Replace pending & copy
                  </UButton>
                </div>
              </template>
              <template v-if="letterText">
                <p role="status">{{ letterCopy === 'success' ? 'Copied. This prompt contains a private credential.' : 'Private prompt' }}</p>
                <p v-if="letterCopy === 'error'" role="alert">Copy failed. Select the prompt below to copy manually.</p>
                <pre tabindex="0" class="max-h-52 overflow-auto whitespace-pre-wrap break-all text-xs select-all">{{ letterText }}</pre>
                <UButton :loading="letterCopy === 'copying'" @click="copyLetter()">Copy again</UButton>
                <UButton class="ml-2" variant="soft" :disabled="letterCopy === 'copying'" @click="letters.load()">Other authors</UButton>
              </template>
            </UiAsyncState>
          </template>
          <template v-else>
            <UiAsyncState :status="busy ? 'loading' : notice ? 'error' : 'ready'" title="Preparing your prompt…">
              <template #loading><p role="status">Preparing your prompt…</p></template>
              <template #error><p role="alert" class="text-error-200">{{ notice }}</p></template>
              <p v-if="cancelling" role="alert">
                Cancel this pending task and invalidate its prompt? Any late submission will be ignored.
                Your saved report will stay available.
              </p>
              <p v-else-if="decision" role="status">{{ decision.description }}</p>
            </UiAsyncState>
            <template v-if="isCopyConsent">
              <ul class="space-y-3 sm:space-y-4">
                <li v-for="item in promptPrivacy.consentItems(workflow)" :key="item.title" class="flex gap-3">
                  <UIcon :name="item.icon" class="mt-0.5 size-[18px] shrink-0 text-secondary-300" aria-hidden="true" />
                  <div>
                    <h3 class="font-semibold text-neutral-50">{{ item.title }}</h3>
                    <p class="mt-0.5 text-[13px] sm:text-sm">{{ item.description }}</p>
                  </div>
                </li>
              </ul>
              <div v-if="mode === 'upload'" class="text-sm">
                <p>{{ forceFull ? 'Collect fresh stats and review them before upload.' : 'Paste this in the same conversation as your local report. Missing the file?' }}</p>
                <UButton variant="link" class="px-0" :disabled="busy || state === 'copying'" @click="forceFull = !forceFull">
                  {{ forceFull ? 'Use existing report' : 'Collect again with Full Workflow' }}
                </UButton>
              </div>
              <p v-if="!local" class="text-xs leading-relaxed">
                This prompt includes a 30-minute submission credential. Share it only with your trusted agent.
              </p>
              <p class="text-xs leading-relaxed text-neutral-400 italic">Your coding agent's data handling depends on its provider and settings.</p>
            </template>
            <UButton v-if="showLetterPrompts" :disabled="busy || state === 'copying'" variant="link" @click="openLetters">
              Letter Prompts
            </UButton>
          </template>
        </template>
        <template #footer="{ close }">
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            class="min-h-11 justify-center rounded-full hover:bg-neutral-50/10 focus-visible:outline-secondary-200"
            :class="isCopyConsent ? 'px-2 text-neutral-400 hover:text-neutral-100 sm:px-5' : 'px-5 text-neutral-200 min-[440px]:flex-1'"
            :disabled="state === 'copying'"
            @click="close"
          >
            {{ decision || letterMode ? 'Close' : 'Cancel' }}
          </UButton>
          <UButton
            v-if="!letterMode && decision?.canCancel && !cancelling"
            color="neutral" variant="ghost" class="justify-center rounded-full text-neutral-200"
            :disabled="busy || state === 'copying'" @click="cancelling = true"
          >
            Cancel task…
          </UButton>
          <UButton
            v-if="!letterMode && (!decision || decision.action || cancelling)"
            type="button"
            color="neutral"
            :icon="cancelling ? undefined : 'i-lucide-copy'"
            :loading="busy || state === 'copying'"
            :class="privacyActionClass"
            @click="confirmCopy"
          >
            {{ confirmLabel }}
          </UButton>
        </template>
      </UModal>
      <UModal
        scrollable
        description="CodeToken Wrapped collects and analyzes your AI coding history locally on your device. This includes parsing, cleaning, and aggregating usage data."
        :ui="privacyModalUi"
      >
        <UButton color="neutral" variant="ghost" icon="i-lucide-shield-check" :class="resourceButtonClass">
          Data privacy
        </UButton>
        <template #title>
          <span class="privacy-shield" aria-hidden="true">
            <UIcon name="i-lucide-shield-check" class="size-7" />
          </span>
          <span class="privacy-title">Your data stays yours.</span>
        </template>
        <template #body>
          <section>
            <h3 class="font-semibold text-neutral-50">Excluded from statistics submissions</h3>
            <ul class="mt-2.5 space-y-2">
              <li v-for="item in promptPrivacy.localItems" :key="item.label" class="flex gap-3">
                <UIcon :name="item.icon" class="mt-0.5 size-[18px] shrink-0 text-secondary-200" aria-hidden="true" />
                {{ item.label }}
              </li>
            </ul>
          </section>
          <section class="border-t border-neutral-50/10 pt-5">
            <h3 class="font-semibold text-neutral-50">What gets uploaded:</h3>
            <p v-for="paragraph in (local ? promptPrivacy.localNotice : promptPrivacy.uploadNotice)" :key="paragraph" class="mt-1">
              {{ paragraph }}
            </p>
          </section>
        </template>
        <template #footer="{ close }">
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            class="min-h-11 justify-center rounded-full px-5 text-neutral-200 hover:bg-neutral-50/10 focus-visible:outline-secondary-200"
            @click="close"
          >
            Cancel
          </UButton>
          <UButton
            to="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            no-prefetch
            color="neutral"
            trailing-icon="i-lucide-arrow-up-right"
            :class="privacyActionClass"
          >
            Privacy Policy<span class="sr-only"> (opens in a new tab)</span>
          </UButton>
        </template>
      </UModal>
    </div>
    <UModal
      v-if="owner" v-model:open="reportsOpen" scrollable
      :title="deleteTarget ? 'Delete your ' + reportName(deleteTarget.agent) + '?' : listing ? 'Report versions' : 'My 2026 Wrapped'"
      :description="listing ? 'Saved reports include their own letters. Older versions are read-only.' : undefined"
      :ui="{
        overlay: 'z-50 overscroll-contain bg-neutral-950/60 backdrop-blur-[3px] motion-reduce:animate-none!',
        content: 'dark max-w-[30rem] divide-y-0 rounded-3xl bg-neutral-950/85 ring-secondary-200/20 shadow-md backdrop-blur-xl motion-reduce:animate-none!',
        header: 'min-h-0 px-5 pt-5 pb-0 pe-14 sm:px-6 sm:pt-6 sm:pe-16',
        title: 'font-[Unbounded,system-ui,sans-serif] text-lg font-medium tracking-tight text-neutral-50 sm:text-xl',
        description: 'mt-2 text-neutral-300',
        close: 'end-3 top-3 size-9 justify-center rounded-full text-neutral-400 hover:bg-white/10 hover:text-white focus-visible:outline-secondary-200',
        body: 'space-y-4 px-5 pt-2 pb-4 text-sm leading-relaxed text-neutral-300 sm:px-6 sm:pt-2 sm:pb-5 [&_button]:rounded-full [&_a]:rounded-full',
      }"
    >
      <template #body>
        <div v-if="deleteTarget" class="space-y-4">
          <p>This permanently deletes this report, all its versions and letters. Its share link will stop working. Your other reports will stay available.</p>
          <div class="flex justify-end gap-2">
            <UButton variant="ghost" color="neutral" @click="deleteTarget = undefined">Cancel</UButton>
            <UButton color="error" @click="confirmDelete">Delete Report</UButton>
          </div>
        </div>
        <UiAsyncState
          v-else-if="panelState !== 'idle'" :status="accessState"
          :title="accessState === 'loading' ? 'Loading your reports…' : 'Could not load your reports'"
        >
          <template #actions>
            <UButton color="secondary" variant="soft" @click="access.load()">Retry</UButton>
          </template>
          <template v-if="listing && history">
            <UiAsyncState :status="history.versions.length ? 'ready' : 'empty'" title="No more saved versions">
              <ul class="mt-3 space-y-2">
                <li v-for="item of history.versions" :key="item.version" class="rounded-2xl bg-white/5 px-3.5 py-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <strong>Version {{ item.reportVersion }} · {{ sourceName(item.agent) }}{{ item.isCurrent ? ' · Current' : '' }}</strong>
                    <UButton :href="privateReportPath(item)" external target="_blank" rel="noopener noreferrer" color="secondary" variant="link">
                      View
                    </UButton>
                  </div>
                  <p class="text-neutral-300">{{ new Date(item.generatedAt).toLocaleString() }}</p>
                  <p>{{ formatReportNumber(item.totalTokens, '—') }} tokens · {{ item.coverageLabel }} · {{ item.received }} {{ item.received === 1 ? 'letter' : 'letters' }}</p>
                </li>
              </ul>
            </UiAsyncState>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <UButton variant="ghost" color="neutral" @click="access.load()">Back to reports</UButton>
              <UButton v-if="history.next" variant="soft" color="secondary" @click="access.load(selected, history.next)">Older versions</UButton>
            </div>
          </template>
          <template v-else>
            <p v-if="refreshing" role="status">Refreshing your reports…</p>
            <UiAsyncState v-else-if="refreshFailed" status="error" title="Could not refresh your reports">
              <template #actions>
                <UButton color="secondary" variant="soft" @click="access.load()">Retry</UButton>
              </template>
            </UiAsyncState>
            <UiAsyncState v-else-if="panelState === 'empty'" status="empty">
              <template #empty><p role="status">No reports yet</p></template>
            </UiAsyncState>
            <article v-for="{ product, report } in rows" :key="product" class="space-y-2 rounded-2xl bg-white/5 px-4 py-3">
              <h3 class="font-semibold text-neutral-50">{{ reportName(product) }}</h3>
              <template v-if="report?.deleting || (report && removing === report.reportId)">
                <p role="status">Deleting report…</p>
                <UButton v-if="report && !removing" :disabled="refreshing" variant="link" @click="access.remove(report.reportId)">Check deletion</UButton>
              </template>
              <template v-else-if="report">
                <p v-if="product === 'legacy'">Archived report · Read-only</p>
                <p v-if="report.current">
                  Ready · {{ formatReportNumber(report.totalTokens) }} tokens · {{ formatReportNumber(report.activeDays) }} active days
                </p>
                <p v-else-if="!report.tasks.length">No saved version</p>
                <div v-for="attempt in report.tasks" :key="attempt.taskId" class="flex flex-wrap items-center gap-2">
                  <strong v-if="product === 'legacy'">{{ attempt.agent === 'all' ? 'All Agents' : sourceName(attempt.agent) }} ·</strong>
                  <span>{{ taskLabels[attempt.status] }}</span>
                  <span v-if="attempt.credentialExpired">Prompt expired</span>
                  <UButton
                    v-if="['queued','processing','awaiting_upload'].includes(attempt.status)" :href="privateReportPath(attempt)"
                    :aria-label="product === 'legacy' ? 'View progress for ' + sourceName(attempt.agent) : undefined"
                    external target="_blank" rel="noopener noreferrer" variant="link">View progress</UButton>
                  <UButton v-if="product !== 'legacy'" variant="soft" @click="manage(product, report.reportId, attempt)">
                    {{ attempt.status === 'failed' ? 'Retry' : attempt.status === 'awaiting_upload' ? 'Resume / Copy Prompt' : 'Manage task' }}
                  </UButton>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <UButton
                    v-if="report.current && product !== 'legacy'" :href="report.isPublic ? report.shareUrl : privateReportPath(report.current)"
                    external target="_blank" rel="noopener noreferrer" color="secondary" variant="soft" trailing-icon="i-lucide-arrow-up-right"
                  >My Link</UButton>
                  <UButton
                    v-if="report.current && (product === 'legacy' || report.isPublic)" :href="privateReportPath(report.current)" external target="_blank"
                    rel="noopener noreferrer" color="secondary" variant="soft">View</UButton>
                  <UButton v-if="product !== 'legacy' && !report.tasks.length" color="secondary" variant="soft" @click="manage(product, report.reportId)">
                    {{ report.current ? 'Regenerate' : 'Create Wrapped' }}
                  </UButton>
                  <UButton v-if="report.current" :disabled="refreshing || !!sharing" variant="link" @click="access.load(report.reportId)">History</UButton>
                  <UButton color="error" variant="ghost" :disabled="refreshing || !!sharing" @click="deleteTarget = report">Delete</UButton>
                </div>
                <div v-if="product !== 'legacy' && report.current" class="space-y-2 border-t border-white/10 pt-2 text-xs">
                  <div class="grid grid-cols-2 gap-2 [&_.ds-price]:text-base">
                    <UiMetric label="Views" :value="fullReportNumber(report.views)" />
                    <UiMetric label="Likes" :value="fullReportNumber(report.likes)" />
                  </div>
                  <p>
                    <strong>{{ report.isPublic ? 'Public' : 'Private' }}</strong> · Sharing lets anyone with the link read and download this report and future versions for this agent. AI letters need separate approval.
                  </p>
                  <a v-if="report.isPublic" :href="report.shareUrl" target="_blank" rel="noopener noreferrer" class="block select-all break-all text-secondary-200">{{ report.shareUrl }}</a>
                  <div class="flex flex-wrap gap-2">
                    <UButton
                      variant="soft" color="secondary" :icon="report.isPublic ? 'i-lucide-copy' : 'i-lucide-share-2'"
                      :title="report.isPublic ? 'Copy link' : 'Enable sharing and copy link'"
                      :disabled="refreshing || !!sharing || !!removing || refreshFailed" @click="changeSharing(report, true)"
                    >Share</UButton>
                    <template v-if="report.isPublic">
                      <UButton
                        variant="ghost" color="neutral" icon="i-lucide-link-2-off" :disabled="refreshing || !!sharing || !!removing"
                        @click="changeSharing(report, false)"
                      >Stop Sharing</UButton>
                      <UButton variant="link" :disabled="refreshing || !!sharing || !!removing" @click="reviewLetters(report)">
                        {{ review?.reportId === report.reportId ? 'Hide details' : 'Review AI letters' }}
                      </UButton>
                    </template>
                  </div>
                  <UiAsyncState
                    v-if="report.isPublic && review?.reportId === report.reportId"
                    :status="review.status" :title="review.status === 'loading' ? 'Loading letters' : 'No AI letters for this version'"
                  >
                    <div v-for="item in review.letters" :key="item.id" class="space-y-1 wrap-anywhere">
                      <strong>{{ letterNames[item.agent] }} · {{ item.isPublic ? 'Public' : 'Private' }}</strong>
                      <p>{{ item.retrospective }}</p>
                      <p>{{ item.outlook }}</p>
                      <UButton
                        variant="soft" color="secondary" :disabled="refreshing || !!sharing || !!removing"
                        @click="changeLetter(report, item)"
                      >{{ item.isPublic ? 'Make letter private' : 'Publish this letter' }}</UButton>
                    </div>
                  </UiAsyncState>
                </div>
              </template>
              <template v-else>
                <p>Not created</p>
                <UButton color="secondary" variant="soft" @click="manage(product)">Create Wrapped</UButton>
              </template>
            </article>
            <UButton color="neutral" variant="ghost" icon="i-lucide-rotate-ccw" :aria-busy="refreshing" :disabled="refreshing || !!removing || !!sharing" @click="access.load()">Refresh</UButton>
          </template>
        </UiAsyncState>
      </template>
    </UModal>
    <div v-if="envelopeUrl" class="text-center">
      <UButton
        :href="envelopeUrl" external target="_blank" rel="noopener noreferrer"
        variant="link" class="text-secondary-200" icon="i-lucide-arrow-up-right"
      >
        View my envelope
      </UButton>
    </div>
    <div role="status" aria-atomic="true">
      <p v-if="notice && !privacyOpen" class="mt-3 text-center font-sans text-sm text-neutral-200">{{ notice }}</p>
      <span v-if="state === 'success'" class="sr-only">Prompt copied.</span>
      <UiAsyncState :status="state === 'error' ? 'error' : 'ready'">
        <template #error>
          <p class="mt-3 text-center font-sans text-sm text-error-200">
            Copy failed. {{ expanded ? 'Select' : 'Expand and select' }} the prompt above to copy it manually.
          </p>
        </template>
      </UiAsyncState>
    </div>
    <div class="prompt-privacy" data-reveal>
      <p class="flex items-center justify-center gap-1.5">
        <UIcon name="i-lucide-lock-keyhole" class="size-3.5 shrink-0" aria-hidden="true" />
        {{ local ? 'No account needed to collect your stats. Sign in to create your online Wrapped report.' : 'Review your stats and optional AI letter together before sending.' }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.prompt-wrapper {
  width: 100%;
  min-width: 0;
  max-width: 44rem;
}

.prompt-bar {
  border-radius: var(--radius-3xl, calc(var(--ui-radius) * 6));
  position: relative;
}

.prompt-glow {
  pointer-events: none;
  filter: blur(14px);
  opacity: 0;
  background: radial-gradient(60% 60% at center, #b4c8ff2e, #0000 70%);
  border-radius: inherit;
  transition: opacity .7s;
  position: absolute;
  inset: -6px;
}

.prompt-bar:focus-within .prompt-glow,
.prompt-bar[data-state=success] .prompt-glow {
  opacity: 1;
}

.prompt-pill {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: .75rem;
  align-items: start;
  -webkit-backdrop-filter: blur(16px) saturate(140%);
  backdrop-filter: blur(16px) saturate(140%);
  background: linear-gradient(#12162480 0%, #06080eb8 100%);
  border: 1px solid #ffffff2e;
  border-radius: inherit;
  padding: .625rem .875rem .625rem 1.5rem;
  transition: border-color .7s, box-shadow .7s, background .7s;
  position: relative;
  overflow: hidden;
  box-shadow: inset 0 1px #ffffff47, inset 0 -1px #ffffff0d, inset 0 -10px 28px #00000052, 0 1px #ffffff0d, 0 20px 50px #00000080;
}

.prompt-rim {
  pointer-events: none;
  mix-blend-mode: screen;
  background: linear-gradient(#ffffff1a 0%, #fff0 38% 70%, #ffffff08 100%);
  border-radius: inherit;
  position: absolute;
  inset: 0;
}

.prompt-sheen {
  pointer-events: none;
  background: radial-gradient(180px 80px at var(--sheen-x, 50%) var(--sheen-y, 50%), #ffffff1f, transparent 70%);
  opacity: 0;
  transition: opacity .5s;
  position: absolute;
  inset: 0;
}

.prompt-pill[data-sheen=on] .prompt-sheen {
  opacity: 1;
}

.prompt-pill:focus-within {
  background: linear-gradient(#141828a6 0%, #04060cd9 100%);
  border-color: #ffffff52;
  box-shadow: inset 0 1px #ffffff5c, inset 0 -1px #ffffff14, inset 0 -12px 32px #0000006b, 0 0 0 4px #ffffff12, 0 24px 64px #0009;
}

.prompt-bar[data-state=success] .prompt-pill {
  border-color: #ffffff3d;
  box-shadow: inset 0 1px #ffffff52, inset 0 -1px #ffffff0f, inset 0 -10px 28px #0000004d, 0 0 0 4px #a0e6c81a, 0 20px 56px #0000007a;
}

.prompt-toggle {
  grid-area: 1 / 2;
  min-height: 2.75rem;
  padding-inline: .75rem;
  font-size: .75rem;
}

.prompt-heading {
  display: none;
}

.prompt-preview,
.prompt-text {
  grid-area: 1 / 1;
  position: relative;
  margin-block: .625rem;
  font: 400 1rem/1.5 var(--font-sans, system-ui, sans-serif);
  text-align: left;
  color: var(--ui-color-neutral-100);
}

.prompt-preview {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* Let the scrolled text fade out before restoring the first line in the same row. */
@media (width > 640px) and (prefers-reduced-motion: no-preference) {
  .prompt-preview {
    transition: opacity .16s .16s;
    @starting-style {
      opacity: 0;
    }
  }
}

.prompt-text {
  height: 1lh;
  padding-right: .75rem;
  visibility: hidden;
  opacity: 0;
  transition: height .32s ease, margin-bottom .32s ease, opacity .16s, visibility .32s;
  mask-image: linear-gradient(black calc(100% - 1rem), transparent);
  padding-bottom: 1rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-anchor: none;
  scrollbar-width: thin;
  scrollbar-color: rgb(255 255 255 / 32%) transparent;
  cursor: text;
  -webkit-user-select: text;
  user-select: text;
}

.expanded .prompt-text {
  height: clamp(12rem, 32svh, 19rem);
  visibility: visible;
  opacity: 1;
}

.prompt-text::-webkit-scrollbar {
  width: 5px;
}

.prompt-text::-webkit-scrollbar-thumb {
  background: rgb(255 255 255 / 32%);
  border-radius: var(--radius-full, 9999px);
}

@supports selector(::-webkit-scrollbar) {
  .prompt-text {
    scrollbar-width: auto;
    scrollbar-color: auto;
  }
}

.prompt-text:focus-visible {
  outline: 2px solid var(--ui-color-secondary-200);
  outline-offset: 4px;
  border-radius: var(--ui-radius);
}

.prompt-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: .75rem;
  margin-top: 1.25rem;
}

.source-button,
.copy-button {
  min-height: 44px;
  padding-inline: 1.125rem;
  font-size: .75rem;
}

.copy-button {
  min-width: 10.75rem;
  color: var(--ui-color-neutral-950);
  cursor: pointer;
  background: var(--ui-color-neutral-50);
  border: 0;
  border-radius: var(--radius-full, 9999px);
  justify-content: center;
  align-items: center;
  gap: 6px;
  font-weight: 500;
  transition: transform .3s, background-color .3s, box-shadow .3s;
  display: grid;
  grid-template-columns: auto auto;
  box-shadow: 0 4px 14px #ffffff1f, inset 0 1px #fff6;
}

.copy-button > :not(.copy-label) {
  grid-area: 1 / 1;
}

.copy-icon-enter-active,
.copy-icon-leave-active {
  transition: opacity .16s, transform .2s ease;
}

.copy-icon-enter-from,
.copy-icon-leave-to {
  opacity: 0;
  transform: scale(.68) rotate(-12deg);
}

.copy-button[aria-disabled=true] {
  cursor: progress;
  opacity: .85;
}

@media (hover: hover) {
  .copy-button[aria-disabled=false]:hover {
    transform: scale(1.04);
  }
}

.copy-button[aria-disabled=false]:active {
  transform: scale(.97);
}

.copy-button:focus-visible {
  outline: 2px solid white;
  outline-offset: 2px;
}

.privacy-shield {
  display: grid;
  place-items: center;
  width: clamp(2.5rem, 12vw, 3rem);
  aspect-ratio: 1;
  margin-bottom: clamp(.75rem, 4vw, 1rem);
  border-radius: calc(var(--ui-radius) * 4);
  color: var(--ui-color-secondary-200);
  background: color-mix(in srgb, var(--ui-color-secondary-400) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--ui-color-secondary-200) 24%, transparent);
  box-shadow: 0 0 36px color-mix(in srgb, var(--ui-color-secondary-400) 14%, transparent);
}

.privacy-title {
  font: 500 clamp(1rem, 5vw, 1.375rem)/1.3 "Unbounded", "Unbounded Fallback", system-ui, sans-serif;
  letter-spacing: -.035em;
}

.consent-shield {
  width: 2.25rem;
  flex-shrink: 0;
  margin-bottom: 0;
  border-radius: calc(var(--ui-radius) * 3);
}

.consent-shield + .privacy-title {
  font-size: clamp(.9375rem, 4.3vw, 1.1875rem);
}

.prompt-privacy {
  margin-top: 1rem;
  text-align: center;
  font: 400 .875rem/1.6 var(--font-sans, system-ui, sans-serif);
  color: var(--ui-color-neutral-300);
  text-shadow: 0 1px 4px var(--ui-color-neutral-950);
}

@media (max-width: 640px) {
  .prompt-pill {
    padding: .5rem .375rem .5rem 1rem;
    column-gap: .375rem;
  }

  .prompt-toggle {
    padding-inline: .5rem;
    gap: .25rem;
    font: 500 .8125rem var(--font-sans, system-ui, sans-serif);
  }

  .prompt-preview,
  .prompt-text {
    font-size: .9375rem;
  }

  .prompt-heading {
    display: block;
    align-self: center;
    font-size: .75rem;
    color: var(--ui-color-neutral-300);
  }

  .prompt-text {
    grid-area: 2 / 1 / auto / -1;
    height: 0;
    margin-block: 0;
    padding-bottom: 0;
    mask-image: none;
  }

  .expanded .prompt-text {
    height: clamp(10rem, 29svh, 17rem);
    margin-bottom: .5rem;
  }

  .prompt-controls {
    gap: .5rem;
    margin-top: 1rem;
  }

  .source-button,
  .copy-button {
    font: 600 .875rem var(--font-sans, system-ui, sans-serif);
    min-width: 0;
    padding-inline: .625rem;
  }

  .copy-button {
    min-width: 8.75rem;
  }
}

@media (max-width: 540px) {
  .prompt-controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    gap: .25rem;
  }

  .source-button,
  .copy-button {
    font-size: .8125rem;
    padding-inline: .375rem;
  }

  .source-button {
    flex-direction: column;
    gap: .125rem;
    text-align: center;
  }

  .copy-button {
    width: auto;
    padding-inline: .75rem;
  }
}

@media (max-height: 620px) {
  .prompt-pill {
    padding-block: .375rem;
  }

  .prompt-controls,
  .prompt-privacy {
    margin-top: .625rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .prompt-glow,
  .prompt-pill,
  .prompt-sheen,
  .prompt-text,
  .copy-button,
  .copy-icon-enter-active,
  .copy-icon-leave-active {
    transition: none;
  }

  .copy-button[aria-disabled=false]:is(:hover, :active) {
    transform: none;
  }
}
</style>
