import { resolveAnnualLevel } from './annual-level.ts'
import type { LetterData } from './letter-data'

// Public display projection of a single-device Codex snapshot.
const totalTokens = 3_989_243_582
export const officialDemo = {
  nickname: '@WalterAIBuilder',
  avatarUrl: '/report/walter-ai-builder.jpg',
  report: {
    personal: true,
    through: '2026-12-25',
    agentCount: 1,
    modelCount: 10,
    modelRequests: null,
    year: 2026,
    timeZone: 'Asia/Shanghai',
    partial: true,
    totalTokens,
    tokens: {
      totalTokens,
      inputTokens: null,
      outputTokens: null,
      cachedReadTokens: null,
      cacheCreationTokens: null,
      reasoningTokens: null,
    },
    unattributed: {
      model: 101765177,
      hour: 0,
      date: 0,
    },
    companions: ['codex'],
    habit: 'Recorded token use peaked at 16:00.',
    activeDays: 83,
    longestStreak: 15,
    sessions: 687,
    identity: resolveAnnualLevel(totalTokens),
    agents: {
      total: 3989243582,
      points: [
        { label: 'Codex', value: 3989243582, share: 1 },
      ],
      peaks: [
        { label: 'Codex', value: 3989243582, share: 1 },
      ],
      partial: true,
    },
    models: {
      total: 3887478405,
      points: [
        { label: 'gpt-6.1-sol', value: 1307459692, share: 0.33632590481232527 },
        { label: 'gpt-6.2-astra', value: 1024604911, share: 0.2635654283460901 },
        { label: 'gpt-6.3-astra', value: 483257936, share: 0.12431141363472088 },
        { label: 'gpt-6.2-sol', value: 479388247, share: 0.12331598971287404 },
        { label: 'gpt-6-astra', value: 301985231, share: 0.07768151987972265 },
        { label: 'codex-auto-review', value: 184654509, share: 0.04749981601505514 },
        { label: 'gpt-6-sol', value: 58593175, share: 0.015072283083203391 },
        { label: 'gpt-6-luna', value: 26085972, share: 0.006710255153172999 },
        { label: 'gpt-6.1-terra', value: 11533814, share: 0.002966913973120836 },
        { label: 'gpt-5.6-sol', value: 9914918, share: 0.002550475389714737 },
      ],
      peaks: [
        { label: 'gpt-6.1-sol', value: 1307459692, share: 0.33632590481232527 },
      ],
      partial: true,
    },
    hours: {
      total: 3989243582,
      points: [
        { label: '00', value: 12101848, share: 0.003033619720441528, activityEvents: 64 },
        { label: '01', value: null, share: null },
        { label: '02', value: 316345, share: 0.00007929949462785148, activityEvents: 1 },
        { label: '03', value: 315307, share: 0.00007903929492365603, activityEvents: 1 },
        { label: '04', value: 2945602, share: 0.0007383860973771945, activityEvents: 10 },
        { label: '05', value: null, share: null },
        { label: '06', value: null, share: null },
        { label: '07', value: null, share: null },
        { label: '08', value: null, share: null },
        { label: '09', value: 116450833, share: 0.029191206454637596, activityEvents: 1111 },
        { label: '10', value: 271188245, share: 0.06797986621414585, activityEvents: 2207 },
        { label: '11', value: 321534659, share: 0.08060040766896445, activityEvents: 2406 },
        { label: '12', value: 270472426, share: 0.06780042893856061, activityEvents: 1923 },
        { label: '13', value: 199599503, share: 0.05003442354350575, activityEvents: 1610 },
        { label: '14', value: 432545762, share: 0.1084280147624237, activityEvents: 3260 },
        { label: '15', value: 473515851, share: 0.11869815449138447, activityEvents: 3693 },
        { label: '16', value: 682829100, share: 0.17116756246247186, activityEvents: 4689 },
        { label: '17', value: 576893363, share: 0.14461221811649205, activityEvents: 4201 },
        { label: '18', value: 398697263, share: 0.09994307311766454, activityEvents: 2913 },
        { label: '19', value: 137789852, share: 0.03454034559878124, activityEvents: 922 },
        { label: '20', value: 26657487, share: 0.00668234126396346, activityEvents: 165 },
        { label: '21', value: 35009149, share: 0.008775886525948417, activityEvents: 234 },
        { label: '22', value: 26838858, share: 0.006727806274126883, activityEvents: 157 },
        { label: '23', value: 3542129, share: 0.0008879199595588896, activityEvents: 21 },
      ],
      peaks: [
        { label: '16', value: 682829100, share: 0.17116756246247186, activityEvents: 4689 },
      ],
      partial: true,
    },
    weekdays: {
      points: [
        { label: 'Mon', value: 59823156.428571425, sampleDays: 14, subtotal: 837524190, share: null },
        { label: 'Tue', value: 49391134, sampleDays: 14, subtotal: 691475876, share: null },
        { label: 'Wed', value: 44822466.25, sampleDays: 12, subtotal: 537869595, share: null },
        { label: 'Thu', value: 58881853.64285714, sampleDays: 14, subtotal: 824345951, share: null },
        { label: 'Fri', value: 32016195.166666668, sampleDays: 12, subtotal: 384194342, share: null },
        { label: 'Sat', value: 43203843.27272727, sampleDays: 11, subtotal: 475242276, share: null },
        { label: 'Sun', value: 44147298.6, sampleDays: 5, subtotal: 220736493, share: null },
      ],
      partial: true,
      total: 3971388723,
      peaks: [],
    },
    months: {
      total: 3989243582,
      points: [
        { label: 'Jan', value: null, share: null, sampleDays: 0, monthState: 'missing' },
        { label: 'Feb', value: null, share: null, sampleDays: 0, monthState: 'missing' },
        { label: 'Mar', value: null, share: null, sampleDays: 0, monthState: 'missing' },
        { label: 'Apr', value: null, share: null, sampleDays: 0, monthState: 'missing' },
        { label: 'May', value: null, share: null, sampleDays: 0, monthState: 'missing' },
        { label: 'Jun', value: null, share: null, sampleDays: 0, monthState: 'missing' },
        { label: 'Jul', value: null, share: null, sampleDays: 0, monthState: 'missing' },
        { label: 'Aug', value: null, share: null, sampleDays: 0, monthState: 'missing' },
        { label: 'Sep', value: 94263511, share: 0.023629419728925443, sampleDays: 15, monthState: 'partial' },
        { label: 'Oct', value: 854226766, share: 0.21413251621294455, sampleDays: 22, monthState: 'partial' },
        { label: 'Nov', value: 1391745412, share: 0.34887451302290523, sampleDays: 24, monthState: 'partial' },
        { label: 'Dec', value: 1649007893, share: 0.4133635510352248, sampleDays: 22, monthState: 'ongoing' },
      ],
      peaks: [
        { label: 'Dec', value: 1649007893, share: 0.4133635510352248, sampleDays: 22, monthState: 'ongoing' },
      ],
      partial: true,
    },
    observedRange: ['2026-01-20', '2026-12-25'],
    coverageNote: [
      'These stats reflect the remaining Codex history on just one',
      'of my computers after I deleted some conversations.',
    ],
  } satisfies LetterData,
  letters: [{
    agent: 'codex' as const,
    language: 'zh-CN',
    date: '2026-12-25',
    message: 'Walter，2026 年的这个收尾很实在：你要在本地验证 AI Coding Wrapped，再亲自看看公开示例。\n愿你在 2027 年每次分享项目时，都能从容地跑一遍本地检查，再留几分钟亲自走一遍读者会看到的示例。',
  }],
}

// The chart and details identify peak markers by point reference.
const { agents, models, hours, weekdays, months }: LetterData = officialDemo.report
for (const series of [agents, models, hours, weekdays, months]) {
  series.peaks = series.points.filter(point => series.peaks.some(peak => peak.label === point.label))
}
