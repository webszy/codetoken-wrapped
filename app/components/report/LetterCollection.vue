<script setup lang="ts">
import { companionsById, type CompanionLetter } from '~/utils/report/companions'
import type { useReportLetters } from '~/composables/useReportLetters'
import { letterProducts } from '~/constants/letter-prompt'
import type { Companion } from '~/utils/report/letter-data'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  year: number
  companions: Companion[]
  letters: CompanionLetter[]
  collection?: ReturnType<typeof useReportLetters>
}>()
const preview = import.meta.dev
const live = props.collection
const disabled = computed(() => !!(live?.copying.value || live?.loading.value || live?.error.value))
const emit = defineEmits<{ receive: [id: Companion], read: [id: Companion] }>()
const rows = computed(() => {
  const latest = live?.latest.value
  const ids = live ? letterProducts.filter(id => props.companions.includes(id)) : [...new Set(props.companions)]
  return ids.map((id) => {
    const readable = props.letters.some(letter => letter.agent === id && letter.message.trim())
    const received = readable || !!latest?.letters.some(letter => letter.agent === id)
    const slot = latest?.scope.slots.find(item => item.agent === id)
    const status = received ? 'Letter received' : slot?.status === 'failed' ? 'Delivery failed'
      : slot?.status === 'queued' || slot?.status === 'processing' ? 'Processing' : 'Awaiting letter'
    return { id, ...companionsById[id], received, readable, slot, status }
  })
})
const count = computed(() => rows.value.filter(row => row.received).length)
const copied = ref<Companion>()
const manual = ref<Companion>()
let copyRequest = 0
let timeout: ReturnType<typeof setTimeout> | undefined

function promptFor(id: Companion) {
  return `${companionsById[id].name}, write me a short year-end letter about coding together in ${props.year}. Use only this conversation. Keep it personal, omit private details, and avoid inventing memories. Reply in plain text without using tools or accessing files.`
}

function resetCopy() {
  copyRequest++
  clearTimeout(timeout)
  copied.value = undefined
  manual.value = undefined
}

async function copy(id: Companion) {
  resetCopy()
  const request = copyRequest
  try {
    await navigator.clipboard.writeText(promptFor(id))
    if (request !== copyRequest) return
    copied.value = id
    timeout = setTimeout(resetCopy, 2500)
  }
  catch {
    if (request === copyRequest) manual.value = id
  }
}

function select(id: Companion, received: boolean) {
  open.value = false
  if (received) emit('read', id)
  else emit('receive', id)
}

watch(open, resetCopy)
onBeforeUnmount(resetCopy)
</script>

<template>
  <UModal
    v-model:open="open"
    title="Collect letters from your AI companions"
    :description="`${count} of ${rows.length} letters received`"
    :transition="false"
    :ui="{ overlay: 'bg-slate-950/75 backdrop-blur-sm z-40', content: 'z-50 max-w-[35rem] rounded-sm ring-0 divide-y-0 bg-transparent' }"
  >
    <template #content="{ close }">
      <div class="collection" lang="en">
        <div class="folio">
          <UButton
            class="dismiss" variant="ghost" icon="i-lucide-x" aria-label="Close collection"
            @click="close()"
          />
          <header>
            <svg viewBox="0 0 244 48" aria-hidden="true" fill="currentColor">
              <g stroke="currentColor" fill="none" opacity=".6">
                <circle cx="122" cy="24" r="22" stroke-dasharray="1 3" />
                <circle cx="122" cy="24" r="18.5" />
                <path d="M8 24H93M151 24H236" />
              </g>
              <path d="M125 12a12.5 12.5 0 1 0 9 16A11.5 11.5 0 0 1 125 12Z" />
              <path d="M131 13q0 5 4 5-4 0-4 5 0-5-4-5 4 0 4-5ZM79 16q0 8 6 8-6 0-6 8 0-8-6-8 6 0 6-8ZM165 16q0 8 6 8-6 0-6 8 0-8-6-8 6 0 6-8Z" />
              <circle cx="8" cy="24" r="2" /><circle cx="236" cy="24" r="2" />
            </svg>
            <h2>Collect letters from your<br><em>AI companions</em></h2>
            <p>{{ count }} of {{ rows.length }} letters received</p>
          </header>
          <UiAsyncState :status="rows.length ? 'ready' : 'empty'" title="No companions in this report">
            <ul>
              <li v-for="row in rows" :key="row.id">
                <span class="medallion" :style="{ '--agent': row.color }">
                  <img :src="row.logo" alt="" width="24" height="24">
                </span>
                <div>
                  <h3>{{ row.name }}</h3>
                  <span :class="{ received: row.received }">{{ row.status }}</span>
                </div>
                <div class="actions">
                  <UButton
                    v-if="row.readable" variant="ghost" trailing-icon="i-lucide-arrow-right"
                    :aria-label="`Read letter from ${row.name}`" @click="select(row.id, true)"
                  >
                    Read letter
                  </UButton>
                  <template v-else-if="live">
                    <span v-if="row.received" class="received">Ready on Replay</span>
                    <template v-else-if="row.slot">
                      <UButton
                        v-if="row.slot.status === 'awaiting_letter' || row.slot.status === 'failed'"
                        class="copy" variant="ghost" :disabled="disabled" :loading="live.copying.value === row.id"
                        :aria-label="`Copy Prompt for ${row.name}`"
                        @click="live.copy(row.id, row.slot.taskId ? 'reissue' : 'create')"
                      >
                        {{ live.copied.value === row.id && live.text.value ? 'Copy again' : !row.slot.taskId ? 'Copy Prompt'
                          : row.slot.recoverable && row.slot.status === 'awaiting_letter' ? 'Reissue original' : 'Reissue & copy' }}
                      </UButton>
                      <UButton
                        v-if="row.slot.canReplace" variant="ghost" :disabled="disabled"
                        :aria-label="`Replace task for ${row.name}`" @click="live.copy(row.id, 'replace')"
                      >
                        Replace & copy
                      </UButton>
                    </template>
                  </template>
                  <template v-else-if="preview">
                    <UButton
                      class="copy" variant="ghost" :icon="copied === row.id ? 'i-lucide-check' : 'i-lucide-copy'"
                      :aria-label="`Copy Prompt for ${row.name}`" @click="copy(row.id)"
                    >
                      {{ copied === row.id ? 'Copied' : 'Copy Prompt' }}
                    </UButton>
                    <UButton
                      variant="ghost" :aria-label="`Add sample letter from ${row.name}`" @click="select(row.id, false)"
                    >
                      Add sample
                    </UButton>
                  </template>
                </div>
                <UiAsyncState v-if="live?.manual.value === row.id && live.text.value" status="error" title="Clipboard unavailable">
                  <template #error>
                    <div role="alert" class="manual">
                      Clipboard unavailable. Select and copy this private prompt.
                      <p tabindex="0" class="break-all whitespace-pre-wrap">{{ live.text.value }}</p>
                    </div>
                  </template>
                </UiAsyncState>
                <UiAsyncState v-else-if="preview && manual === row.id" status="error" title="Clipboard unavailable">
                  <template #error>
                    <div role="alert" class="manual">
                      Clipboard unavailable. Select and copy this prompt.
                      <p tabindex="0">{{ promptFor(row.id) }}</p>
                    </div>
                  </template>
                </UiAsyncState>
              </li>
            </ul>
          </UiAsyncState>
          <span role="status" class="sr-only">{{ copied ? 'Prompt copied for ' + companionsById[copied].name : '' }}</span>
          <template v-if="live">
            <UiAsyncState :status="live.error.value || live.notice.value ? 'error' : live.loading.value ? 'loading' : 'ready'">
              <template #loading><p role="status" class="note">Checking letters…</p></template>
              <template #error>
                <p role="alert" class="note">
                  {{ live.error.value || live.notice.value }}
                  <UButton variant="ghost" :disabled="live.loading.value" @click="live.retry()">Retry</UButton>
                </p>
              </template>
            </UiAsyncState>
            <p v-if="live.copied.value && live.text.value" role="status" class="note">Private prompt copied for {{ companionsById[live.copied.value].name }}.</p>
            <p class="note">Give each private prompt only to its named author. Replacing a task retires its previous submission. New letters appear on Replay.</p>
          </template>
          <p v-else-if="preview && count < rows.length" class="note">Sample letters stay in this preview. No messages are sent.</p>
        </div>
      </div>
    </template>
  </UModal>
</template>

<style scoped>
.collection {
  --ui-paper: #fff0d8;
  --ui-gold: #edc688;
  --ui-border: #ddb4716b;
  --ui-mist: #bdccdb;
  position: relative;
  display: flex;
  min-height: 0;
  padding: 13px;
  color: var(--ui-mist);
  font: 13px/1.45 Georgia, serif;
  background:
    radial-gradient(ellipse at 50% 0, #5983ac45, transparent 68%),
    linear-gradient(#12223bb0, #0c1b30cf),
    url('../../assets/letter/observatory.webp') center top / 115% auto;
}
.collection::before {
  content: '';
  position: absolute;
  inset: 8px;
  border: 1px solid var(--ui-border);
  outline: 1px solid var(--ui-border);
  outline-offset: 4px;
  pointer-events: none;
}
.folio {
  width: 100%;
  padding: 20px clamp(12px, 5vw, 32px);
  overflow: auto;
  overscroll-behavior: contain;
}
.collection button {
  min-height: 42px;
  justify-content: center;
  color: var(--ui-gold);
  font: 14px Georgia, serif;
  background: transparent;
}
.collection button:hover { color: var(--ui-paper); background: #ebca8812; }
.collection button:focus-visible, .manual p:focus-visible { outline: 2px solid var(--ui-paper); }
.collection .dismiss { position: absolute; top: 13px; right: 13px; width: 42px; }
header { text-align: center; }
header svg { width: min(65%, 244px); margin: auto; color: var(--ui-gold); }
h2, h3 { color: var(--ui-paper); font: 27px/1.1 ReportSerif, Georgia, serif; }
h2 { margin: 11px 0 16px; font-size: clamp(26px, 6.4vw, 38px); }
em { font: 1.08em ReportItalic, Georgia, serif; color: var(--ui-gold); }
header p { font-size: 12px; text-transform: uppercase; letter-spacing: .14em; }
ul { margin: 23px 0 8px; border-top: 1px solid var(--ui-border); }
li {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 14px;
  min-height: 86px;
  padding-block: 12px;
  border-bottom: 1px solid var(--ui-border);
}
.medallion {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid var(--ui-border);
  background: radial-gradient(circle, color-mix(in srgb, var(--agent) 20%, transparent), transparent 78%);
}
.received { color: var(--ui-gold); }
.actions { display: flex; gap: 4px; }
.collection .copy { min-width: 126px; border: 1px solid var(--ui-border); border-radius: calc(var(--ui-radius) * 8); }
.manual { grid-column: 1 / -1; font: 13px/1.55 system-ui, sans-serif; }
.manual p { margin-top: 6px; user-select: all; color: var(--ui-paper); }
.note { margin-top: 19px; text-align: center; font: 12px/1.5 system-ui, sans-serif; }
@media (max-width: 540px) {
  .actions { flex-direction: column; gap: 0; }
  li { gap: 10px; padding-block: 9px; }
  h3 { font-size: 24px; }
  .medallion { width: 38px; height: 38px; }
  .collection .copy { min-width: 112px; font-size: 13px; padding-inline: 5px; }
}
@media (max-width: 374px) {
  .folio { padding-inline: 10px; }
  li { grid-template-columns: auto 1fr; }
  .actions { grid-column: 1 / -1; flex-direction: row; justify-content: space-evenly; }
}
@media (max-height: 620px) {
  .folio { padding-block: 10px; }
  header svg { width: 148px; }
  h2 { font-size: 25px; margin: 4px 0 7px; }
  ul { margin-top: 13px; }
  li { min-height: 65px; padding-block: 6px; }
}
</style>
