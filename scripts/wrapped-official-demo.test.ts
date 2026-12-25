import assert from 'node:assert/strict'
import { test } from 'node:test'
import { featuredReportUrl, isWrappedReportRoute } from '../app/constants/featured-report.ts'
import { createLetterPrompt } from '../app/constants/letter-prompt.ts'
import { createTaskPrompt, wrappedOrigin } from '../app/constants/prompt.ts'
import { officialDemo } from '../app/utils/report/official-demo.ts'
import { annualLevelLabel, resolveAnnualLevel } from '../app/utils/report/annual-level.ts'

test('the named public snapshot is separate from every private-report URL', () => {
  assert.equal(featuredReportUrl, '/report/WalterAIBuilder')
  assert.ok(isWrappedReportRoute('WalterAIBuilder', {}))
  for (const query of [{ task: '' }, { version: '1' }, { task: 'invalid' }]) {
    assert.ok(isWrappedReportRoute('2026', query))
    assert.equal(isWrappedReportRoute('WalterAIBuilder', query), false)
  }
  assert.equal(isWrappedReportRoute(crypto.randomUUID(), {}), false)
})

test('the official edition carries Codex display data and no account binding', () => {
  const { nickname, report, avatarUrl, owner, inbox, letters } = officialDemo
  assert.equal(nickname, '@WalterAIBuilder')
  assert.equal(avatarUrl, '/report/walter-ai-builder.jpg')
  assert.equal(owner, undefined)
  assert.equal(inbox, undefined)
  assert.deepEqual(report.companions, ['codex'])
  assert.equal(letters.length, 1)
  assert.equal(letters[0]?.agent, 'codex')
  assert.equal(letters[0]?.message.split('\n').length, 2)
  assert.equal(report.tokens.totalTokens, report.totalTokens)
  assert.equal(report.totalTokens, 3_989_243_582)
  assert.deepEqual(report.identity, resolveAnnualLevel(report.totalTokens))
  assert.ok(report.identity)
  assert.equal(annualLevelLabel(report.identity), 'Lv.3 · AI Geek')
  assert.equal(report.agents.total, report.totalTokens)
  assert.equal(report.models.total! + (report.unattributed.model ?? 0), report.totalTokens)
  assert.ok(report.observedRange && report.observedRange[0] <= report.observedRange[1])
  for (const series of [report.agents, report.models, report.hours, report.weekdays, report.months]) {
    assert.ok(series.peaks.every(point => series.points.includes(point)))
  }
  assert.doesNotMatch(JSON.stringify(officialDemo), /ct[wl]1_|clerkUserId|file:\/\/|\/Users\/|tokenHash/)
})

test('all credential prompts pin their submission to loopback during local acceptance', () => {
  const taskId = crypto.randomUUID()
  const expiry = new Date(Date.now() + 60000).toISOString()
  const report = { taskId, expiresAt: expiry, agent: 'codex' as const, year: 2026, submissionToken: 'ctw1_' + '0'.repeat(64) }
  const letter = { taskId, reportId: crypto.randomUUID(), version: 1, tokenVersion: 1, expiresAt: expiry,
    agent: 'codex' as const, submissionToken: 'ctl1_' + '0'.repeat(64) }
  for (const origin of ['http://127.0.0.1:8797', 'http://localhost:8797']) {
    const cases = [
      [createTaskPrompt('codex', report, 'full', origin), 'report-tasks'],
      [createTaskPrompt('codex', report, 'upload', origin), 'report-tasks'],
      [createLetterPrompt(letter, false, origin), 'letter-tasks'],
    ]
    for (const [prompt, kind] of cases) {
      assert.ok(prompt?.includes(origin + '/skill.md'))
      assert.ok(prompt?.includes(origin + '/api/' + kind + '/' + taskId + '/submit'))
      assert.ok(!prompt?.includes(wrappedOrigin))
    }
  }
  const untrusted = 'http://localhost:8797@elsewhere.test'
  assert.equal(createTaskPrompt('codex', report, 'full', untrusted), createTaskPrompt('codex', report))
  assert.equal(createLetterPrompt(letter, false, untrusted), createLetterPrompt(letter))
})
