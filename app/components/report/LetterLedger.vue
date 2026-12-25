<script setup lang="ts">
import type { LetterData } from '~/utils/report/letter-data'
import { formatReportNumber, fullReportNumber } from '~/utils/report/format-number'
import { part } from '~/utils/report/habits-print'

const { report } = defineProps<{ report: LetterData }>()
const dimensions = [
  ['Agents', report.agents], ['Models', report.models],
  ['Hours · ' + report.timeZone, report.hours], [report.personal ? 'Weekdays · average per observed day' : 'Weekdays', report.weekdays], ['Months', report.months],
] as const
const metrics = [
  ['Total', report.tokens.totalTokens],
  ['Input', report.tokens.inputTokens],
  ['Cache read', report.tokens.cachedReadTokens],
  ['Cache creation', report.tokens.cacheCreationTokens],
  ['Output', report.tokens.outputTokens],
  ['Reasoning', report.tokens.reasoningTokens],
] as const
const counts = [
  ['Sessions', report.sessions],
  ['Model requests', report.modelRequests],
  ['Included agents', report.agentCount],
  ['Agent products', report.agents.points.length],
  ['Identified models', report.modelCount],
] as const
</script>

<template>
  <div class="ledger">
    <section>
      <h3>Tokens <small v-if="report.partial">Partial coverage</small></h3>
      <p>Input includes cache reads and creation. Output includes reasoning.</p>
      <dl>
        <div v-for="[title, value] in metrics" :key="title" class="count">
          <dt>{{ title }}</dt>
          <dd :title="fullReportNumber(value)">{{ formatReportNumber(value) }}</dd>
        </div>
        <template v-if="report.personal">
          <div v-for="[title, value] in counts" :key="title" class="count">
            <dt>{{ title }}</dt>
            <dd :title="fullReportNumber(value)">{{ formatReportNumber(value) }}</dd>
          </div>
        </template>
      </dl>
    </section>
    <section v-if="Object.keys(report.unattributed).length">
      <h3>Unattributed tokens</h3>
      <p>The same tokens can lack several labels. These counts overlap.</p>
      <dl>
        <div v-for="(amount, field) in report.unattributed" :key="field" class="count">
          <dt>Missing {{ field }}</dt>
          <dd :title="fullReportNumber(amount ?? null)">{{ formatReportNumber(amount ?? null) }}</dd>
        </div>
      </dl>
    </section>
    <section v-for="[title, series] in dimensions" :key="title">
      <h3>{{ title }} <small v-if="series.partial">Partial coverage</small></h3>
      <p v-if="report.personal && series === report.weekdays">Completed days with known totals, including zeros. Each row shows days sampled, tokens per day and the sample total.</p>
      <p v-if="report.personal && series === report.months">Observed totals only. … marks future months at collection time.</p>
      <p v-if="series.total === null">Unknown</p>
      <dl>
        <div v-for="point in series.points" :key="point.label" :class="{ peak: series.peaks.includes(point) }">
          <dt>
            {{ point.label }}
            <small v-if="point.monthState"> · {{ point.monthState }}</small>
            <small v-if="point.sampleDays !== undefined && point.monthState !== 'future'"> · {{ formatReportNumber(point.sampleDays) }} days</small>
            <small v-if="point.activityEvents !== undefined" :title="fullReportNumber(point.activityEvents)"> · {{ formatReportNumber(point.activityEvents) }} events</small>
            <small v-if="series.peaks.includes(point)"> · Peak</small>
          </dt>
          <dd v-if="point.monthState === 'future'">…</dd>
          <dd v-else :title="fullReportNumber(point.value)">{{ formatReportNumber(point.value) }}</dd>
          <dd v-if="point.subtotal !== undefined" :title="fullReportNumber(point.subtotal)">{{ formatReportNumber(point.subtotal) }}</dd>
          <dd v-else>{{ point.share === null ? '—' : part(point) }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.ledger { font-variant-numeric: tabular-nums; }
.ledger section + section { margin-top: 24px; }
.ledger h3 { font: 29px ReportItalic, serif; color: var(--ui-gold); }
.ledger p { font: 14px/1.5 system-ui, sans-serif; opacity: .82; margin: 6px 0; }
.ledger dl > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, auto) minmax(70px, auto);
  gap: 8px;
  border-bottom: 1px solid var(--ui-border);
  padding: 8px 0;
  font: 14px/1.6 system-ui, sans-serif;
}
.ledger dl > .count { grid-template-columns: 1fr auto; }
.ledger dt { overflow-wrap: anywhere; }
.ledger dd { text-align: right; overflow-wrap: anywhere; }
.ledger small { font: 13px system-ui, sans-serif; }
.peak { color: var(--ui-gold); }
</style>
