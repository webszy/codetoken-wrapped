<script setup lang="ts">
import type { LetterData } from '~/utils/report/letter-data'
import { numberLabel } from '~/utils/report/annual-print'
import { part } from '~/utils/report/habits-print'

const { report } = defineProps<{ report: LetterData }>()
const dimensions = [
  ['Agents', report.agents], ['Models', report.models],
  ['Hours · ' + report.timeZone, report.hours], ['Weekdays', report.weekdays], ['Months', report.months],
] as const
const metrics = [
  ['Total', report.tokens.totalTokens],
  ['Input', report.tokens.inputTokens],
  ['Cache read', report.tokens.cachedReadTokens],
  ['Cache creation', report.tokens.cacheCreationTokens],
  ['Output', report.tokens.outputTokens],
  ['Reasoning', report.tokens.reasoningTokens],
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
          <dd>{{ numberLabel(value) }}</dd>
        </div>
      </dl>
    </section>
    <section v-if="Object.keys(report.unattributed).length">
      <h3>Unattributed tokens</h3>
      <p>The same tokens can lack several labels. These counts overlap.</p>
      <dl>
        <div v-for="(amount, field) in report.unattributed" :key="field" class="count">
          <dt>Missing {{ field }}</dt>
          <dd>{{ numberLabel(amount ?? null) }}</dd>
        </div>
      </dl>
    </section>
    <section v-for="[title, series] in dimensions" :key="title">
      <h3>{{ title }} <small v-if="series.partial">Partial coverage</small></h3>
      <p v-if="!series.points.length">Unknown</p>
      <dl>
        <div v-for="point in series.points" :key="point.label" :class="{ peak: series.peaks.includes(point) }">
          <dt>{{ point.label }}<small v-if="series.peaks.includes(point)"> · Peak</small></dt>
          <dd>{{ numberLabel(point.value) }}</dd>
          <dd>{{ point.share === null ? '—' : part(point) }}</dd>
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
  grid-template-columns: 1fr auto 70px;
  gap: 8px;
  border-bottom: 1px solid var(--ui-border);
  padding: 8px 0;
  font: 14px/1.6 system-ui, sans-serif;
}
.ledger dl > .count { grid-template-columns: 1fr auto; }
.ledger dt { overflow-wrap: anywhere; }
.ledger dd { text-align: right; }
.ledger small { font: 13px system-ui, sans-serif; }
.peak { color: var(--ui-gold); }
</style>
