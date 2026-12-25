<script setup lang="ts">
import { agentNames, ranges, type OperatorStats, type StatsRange } from '../../shared/wrapped/distribution'

if (import.meta.server && !useRequestEvent()?.context.wrappedOperator) throw createError({ statusCode: 403 })
useHead({ title: 'CodeToken Wrapped Analytics', meta: [{ name: 'robots', content: 'noindex,nofollow' }] })

const labels = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days', all: 'All time' }
const channelNames = {
  x: 'X / Twitter', youtube: 'YouTube', github: 'GitHub', reddit: 'Reddit', discord: 'Discord',
  linkedin: 'LinkedIn', producthunt: 'Product Hunt', search: 'Search', direct_or_unknown: 'Direct / unknown', other: 'Other',
}
const streams = ['distribution', 'demo'] as const
const range = ref<StatsRange>('7d')
const stats = shallowRef<OperatorStats>()
const loading = ref(true)
const error = ref('')
const cursors = ref([0])
const number = (n?: number | null) => n == null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const percent = (n: number | null) => n == null ? '—' : (100 * n).toFixed(1) + '%'
const stamp = (iso: string) => iso.slice(0, 16).replace('T', ' ') + ' UTC'
const short = (day: string) => new Date(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const height = (n: number | null | undefined, max: number) => n ? Math.max(2, n / max * 100) + '%' : '0%'
const peak = computed(() => Math.max(...(stats.value?.daily.map(day => day.business?.ready ?? 0) ?? [0])))
const traffic = computed(() => streams.map((key) => {
  const group = key === 'demo' ? stats.value?.official : stats.value?.normal
  return {
    key, group, title: key === 'demo' ? 'Official demo' : 'Report distribution',
    channels: group?.channels.slice().sort((a, b) => b.views - a.views),
    max: Math.max(...(stats.value?.daily.map(day => day[key]?.views ?? 0) ?? [0])),
  }
}))

async function load(selected = range.value, pages = cursors.value) {
  loading.value = true
  range.value = selected
  cursors.value = pages
  error.value = ''
  try {
    const response = await $fetch<{ data: OperatorStats }>('/api/admin/stats', {
      query: { range: selected, after: pages.at(-1) }, retry: 0, cache: 'no-store',
    })
    if (!response.data) throw new Error()
    stats.value = response.data
  }
  catch (e) {
    stats.value = undefined
    error.value = [401, 403].includes((e as { status?: number }).status ?? 0)
      ? 'An administrator session is required.' : 'Could not load analytics.'
  }
  finally { loading.value = false }
}
onMounted(() => load())
</script>

<template>
  <UContainer as="main" class="analytics py-8 sm:py-12">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="ds-eyebrow">CodeToken Wrapped</p>
        <h1 class="text-4xl font-bold tracking-tight">Analytics</h1>
      </div>
      <div class="flex flex-wrap gap-1" role="group" aria-label="UTC date range">
        <UButton
          v-for="r in ranges" :key="r" size="sm" :disabled="loading" :aria-pressed="range === r"
          :variant="range === r ? 'solid' : 'ghost'" :color="range === r ? 'primary' : 'neutral'" @click="load(r, [0])"
        >{{ labels[r] }}</UButton>
        <UButton icon="i-lucide-rotate-ccw" aria-label="Refresh" variant="outline" color="neutral" size="sm" :loading="loading" @click="load()" />
      </div>
    </header>
    <UiAsyncState :status="error ? 'error' : stats ? 'ready' : 'loading'" :title="error || 'Loading analytics'">
      <template #actions><UButton @click="load()">Try again</UButton></template>
      <template v-if="stats">
        <div class="line">
          <h2>Current totals</h2>
          <span>Updated {{ stamp(stats.dataUpdatedAt) }}</span>
        </div>
        <div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <UCard
            v-for="item in [
              ['Known users', number(stats.current.known)], ['Total reports', number(stats.current.reports)],
              ['Public reports', number(stats.current.published)], ['Share rate', percent(stats.current.shareRate)],
              ['Report views', number(stats.normal.views)], ['Active likes', number(stats.normal.likes)],
            ]"
            :key="item[0]" class="panel" :ui="{ body: 'p-4 sm:p-4' }"
          >
            <UiMetric :label="item[0]!" :value="item[1]" />
          </UCard>
        </div>
        <p class="note">Known users own a retained draft or report. Views and likes include paused shares and exclude the official demo.</p>
        <div class="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <UCard class="panel">
            <div class="line"><h2>Daily report generation</h2><span>{{ labels[stats.range] }} · UTC</span></div>
            <strong class="text-3xl">{{ number(stats.period.ready) }}</strong> saved versions
            <div class="chart" aria-label="Saved versions by UTC date">
              <div v-for="day in stats.daily" :key="day.date" :title="day.date + ' · ' + number(day.business?.ready)">
                <small v-if="stats.daily.length <= 7">{{ number(day.business?.ready) }}</small>
                <i :style="{ height: height(day.business?.ready, peak) }" />
              </div>
            </div>
            <div class="axis" :class="{ endpoints: stats.daily.length > 7 }">
              <template v-for="(day, i) in stats.daily" :key="day.date">
                <span v-if="stats.daily.length <= 7 || i === 0 || i === stats.daily.length - 1">{{ short(day.date) }}</span>
              </template>
            </div>
          </UCard>
          <UCard class="panel">
            <div class="line"><h2>Agent distribution</h2><span>Current reports</span></div>
            <div v-for="a in stats.agents" :key="a.agent" class="agent">
              <div class="flex justify-between"><strong>{{ agentNames[a.agent] }}</strong><span>{{ number(a.reports) }} · {{ percent(a.share) }}</span></div>
              <div class="track"><i :style="{ width: height(a.reports, stats.current.reports) }" /></div>
            </div>
          </UCard>
        </div>
        <div class="grid gap-4 md:grid-cols-3">
          <UCard
            v-for="section in [
              { name: 'Growth', rows: {
                'New known users': number(stats.period.known), 'Active report users': number(stats.period.active),
                'First reports': number(stats.period.reports), 'Deleted reports': number(stats.period.deleted),
                'Report users now': number(stats.current.users), 'Reports per user now': number(stats.current.perUser),
              } },
              { name: 'Generation', rows: {
                'Tasks created': number(stats.period.created), 'Uploads accepted': number(stats.period.uploaded),
                'Generated': number(stats.period.ready), 'Regenerated': number(stats.period.regenerated),
                'Failed': number(stats.period.failed), 'Success rate': percent(stats.period.successRate),
              } },
              { name: 'Task status', rows: {
                'Pending': number(stats.current.pending), 'Waiting for upload': number(stats.current.waiting),
                'Queued': number(stats.current.queued), 'Processing': number(stats.current.processing),
                'Expired or canceled': number(stats.current.closed),
              } },
            ]"
            :key="section.name" class="panel"
          >
            <div class="line"><h2>{{ section.name }}</h2><span>{{ section.name === 'Task status' ? 'Now' : labels[stats.range] }}</span></div>
            <dl><div v-for="(n, key) in section.rows" :key="key"><dt>{{ key }}</dt><dd>{{ n }}</dd></div></dl>
          </UCard>
        </div>
        <UCard class="panel">
          <div class="line"><h2>Agents</h2><span>{{ number(stats.current.private) }} private reports · {{ number(stats.current.versions) }} saved versions</span></div>
          <div class="scroll">
            <table aria-label="Reports by agent">
              <thead><tr><th>Agent</th><th>Users</th><th>Reports</th><th>Public</th><th>Versions</th><th>Generated · {{ labels[stats.range] }}</th></tr></thead>
              <tbody><tr v-for="a in stats.agents" :key="a.agent">
                <th>{{ agentNames[a.agent] }}</th><td>{{ number(a.users) }}</td><td>{{ number(a.reports) }}</td>
                <td>{{ number(a.published) }}</td><td>{{ number(a.versions) }}</td><td>{{ number(a.generated) }}</td>
              </tr></tbody>
            </table>
          </div>
        </UCard>
        <div class="line">
          <h2>Distribution · {{ labels[stats.range] }}</h2>
          <span>Tracking since {{ stamp(stats.coverageAt) }}</span>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <UCard v-for="{ key, title, group, max, channels } in traffic" :key="key" class="panel">
            <template v-if="group">
              <div class="line"><h2>{{ title }}</h2><span>{{ key === 'demo' ? 'WalterAIBuilder' : 'Excludes demo' }}</span></div>
              <dl>
                <div><dt>Lifetime views / current likes</dt><dd>{{ number(group.views) }} / {{ number(group.likes) }}</dd></div>
                <div><dt>New views</dt><dd>{{ number(group.gainedViews) }}</dd></div>
                <div><dt>Likes added / removed</dt><dd>{{ number(group.added) }} / {{ number(group.removed) }}</dd></div>
                <div><dt>Referred tasks / reports</dt><dd>{{ number(group.tasks) }} / {{ number(group.reports) }}</dd></div>
              </dl>
              <div class="chart compact" :aria-label="title + ' daily views'">
                <div v-for="day in stats.daily" :key="day.date" :title="day.date + ' · ' + number(day[key]?.views)">
                  <small v-if="stats.daily.length <= 7">{{ number(day[key]?.views) }}</small>
                  <i :style="{ height: height(day[key]?.views, max) }" />
                </div>
              </div>
              <div class="axis"><span>Daily views</span><span>UTC</span></div>
              <dl>
                <div v-for="row in channels" :key="row.channel">
                  <dt>{{ channelNames[row.channel] }}</dt>
                  <div class="track"><i :style="{ width: height(row.views, group.gainedViews) }" /></div>
                  <dd>{{ number(row.views) }}</dd>
                </div>
              </dl>
              <p v-if="key === 'demo'" class="note">For demo visits that continued to the homepage, see the page view funnel in GA4.</p>
              <p v-else class="note">Currently public reports average {{ number(stats.current.averageViews) }} views. {{ percent(stats.current.reach) }} have been visited.</p>
            </template>
          </UCard>
        </div>
        <UCard class="panel">
          <div class="line"><h2>Public reports</h2><span>Lifetime engagement · Referrals for {{ labels[stats.range] }}</span></div>
          <UiAsyncState :status="stats.sources.length ? 'ready' : 'empty'" title="No public reports on this page">
            <div class="scroll">
              <table aria-label="Public report distribution">
                <thead><tr><th>Source · Daily views</th><th>Shared since (UTC)</th><th>Views</th><th>Likes</th><th>Referred tasks</th><th>Referred reports</th></tr></thead>
                <tbody><tr v-for="source in stats.sources" :key="source.label">
                  <td><details>
                    <summary>{{ agentNames[source.agent] }} · {{ source.label }}</summary>
                    <div class="max-h-44 overflow-auto">
                      <div v-for="(n, i) in source.daily" :key="i">{{ stats.daily[i]?.date }} · {{ number(n) }}</div>
                    </div>
                  </details></td>
                  <td>{{ source.enabled ? stamp(new Date(source.enabled * 1000).toISOString()).slice(0, 16) : '—' }}</td>
                  <td>{{ number(source.views) }}</td><td>{{ number(source.likes) }}</td><td>{{ number(source.tasks) }}</td><td>{{ number(source.successes) }}</td>
                </tr></tbody>
              </table>
            </div>
          </UiAsyncState>
          <div v-if="stats.next || cursors.length > 1" class="flex justify-end gap-2 pt-3">
            <UButton variant="outline" :disabled="loading || cursors.length === 1" @click="load(range, cursors.slice(0, -1))">Previous</UButton>
            <UButton variant="outline" :disabled="loading || !stats.next" @click="load(range, [...cursors, stats.next!])">Next</UButton>
          </div>
        </UCard>
        <UCard class="panel">
          <div class="line"><h2>Daily trends</h2><span>UTC · {{ stats.range === 'all' ? 'Latest 366 days at most' : labels[stats.range] }}</span></div>
          <p class="note">Retained business records {{ stats.businessStart ? 'from ' + stats.businessStart : 'unavailable' }}. Deletions, referrals, channels and daily engagement start {{ stamp(stats.coverageAt) }}. The first day may be partial. A dash indicates unavailable data.</p>
          <div class="scroll max-h-96">
            <table aria-label="Daily growth, generated versions per agent and engagement">
              <thead><tr>
                <th>Date</th><th>New known</th><th>New reports</th><th>Deleted</th><th>Tasks</th><th>Uploads</th><th>Generated</th><th>Failed</th>
                <th v-for="a in stats.agents" :key="a.agent">{{ agentNames[a.agent] }}</th>
                <th>Views</th><th>Likes + / −</th><th>Demo views</th><th>Demo likes + / −</th>
              </tr></thead>
              <tbody><tr v-for="d in stats.daily" :key="d.date">
                <th>{{ d.date }}</th><td>{{ number(d.business?.known) }}</td><td>{{ number(d.business?.reports) }}</td><td>{{ number(d.deleted) }}</td>
                <td>{{ number(d.business?.created) }}</td><td>{{ number(d.business?.uploaded) }}</td><td>{{ number(d.business?.ready) }}</td><td>{{ number(d.business?.failed) }}</td>
                <td v-for="a in stats.agents" :key="a.agent">{{ number(d.business?.agents[a.agent]) }}</td>
                <template v-for="key in streams" :key="key"><td>{{ number(d[key]?.views) }}</td><td>{{ number(d[key]?.added) }} / {{ number(d[key]?.removed) }}</td></template>
              </tr></tbody>
            </table>
          </div>
        </UCard>
      </template>
    </UiAsyncState>
  </UContainer>
</template>

<style scoped>
.analytics { display: grid; gap: 1rem; grid-template-columns: minmax(0, 1fr); font-size: .875rem; font-variant-numeric: tabular-nums; color: var(--ui-text-muted); }
.panel { min-width: 0; background: var(--ui-bg); border: 1px solid var(--ui-border); }
.analytics :deep(h2), h1, strong, dd { color: var(--ui-text-highlighted); }
.analytics :deep(h2) { font-weight: 650; font-size: 1.065rem; letter-spacing: -.025em; }
.analytics :deep(:has(> .ds-price) > h2) { font-size: .84rem; font-weight: 500; color: var(--ui-text-muted); }
.analytics :deep(.ds-price) { font-size: 1.75rem; margin: .25rem 0 0; line-height: 1.25; letter-spacing: -.04em; }
header { margin-bottom: .75rem; }
.line, dl > div, .axis { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.line { flex-wrap: wrap; font-size: .78rem; }
.line + * { margin-top: .8rem; }
.note, .axis { font-size: .8rem; line-height: 1.6; }
.agent, dl + .note { margin-top: .95rem; }
.track { background: var(--ui-bg-accented); height: .375rem; border-radius: var(--ui-radius); margin-top: .35rem; }
i { display: block; background: var(--ui-primary); border-radius: var(--ui-radius); }
.track i { height: 100%; }
dl > div { padding-block: .45rem; border-bottom: 1px solid var(--ui-border-muted); }
dd { font-weight: 600; }
dl .track { margin: 0 0 0 auto; width: 35%; }
dl .track + dd { min-width: 3rem; text-align: right; }
.chart { display: flex; height: 10.5rem; margin-top: 2.5rem; background: repeating-linear-gradient(to top, var(--ui-border-muted) 0 1px, transparent 1px 25%); }
.compact { height: 5rem; }
.chart > div { display: flex; flex: 1; min-width: 0; flex-direction: column; justify-content: flex-end; align-items: center; }
.chart i { width: min(68%, 3.25rem); flex-shrink: 0; border-radius: var(--ui-radius) var(--ui-radius) 0 0; }
.chart > div:hover i, .compact i { background: var(--ui-info); }
.chart small { margin-bottom: .3rem; color: var(--ui-text); }
.axis { margin: .5rem 0; gap: 0; font-size: clamp(.62rem, 2vw, .76rem); }
.axis span { flex: 1; text-align: center; }
.compact + .axis { justify-content: space-between; }
.compact + .axis span, .endpoints span { flex: none; }
.scroll { overflow: auto; }
table { width: 100%; white-space: nowrap; text-align: right; }
td, th { padding: .65rem .8rem; border-bottom: 1px solid var(--ui-border-muted); }
th { font-weight: 500; }
tr > :first-child { text-align: left; padding-left: 0; position: sticky; left: 0; background: var(--ui-bg); }
tbody { color: var(--ui-text-highlighted); }
summary { cursor: pointer; }
</style>
