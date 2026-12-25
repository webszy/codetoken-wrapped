import assert from 'node:assert/strict'
import { test } from 'node:test'
import { annualLevelLabel, resolveAnnualLevel } from '../app/utils/report/annual-level.ts'
import { formatReportNumber } from '../app/utils/report/format-number.ts'

test('each annual level includes its exact lower bound and excludes the next one', () => {
  for (const [low, high, level, title, comment] of [
    [0, 99_999_999, 1, 'Zen Coder', 'You still touch grass. Respect. Suspicious, but respect.'],
    [100_000_000, 999_999_999, 2, 'AI Explorer', 'Just trying AI out, you said. We\'ve all heard that one.'],
    [1_000_000_000, 4_999_999_999, 3, 'AI Geek', 'You said "one more prompt." A billion tokens ago.'],
    [5_000_000_000, 19_999_999_999, 4, 'Token Wizard', 'Your AI assistant is starting to ask for vacation days.'],
    [20_000_000_000, 99_999_999_999, 5, 'Token Devourer', 'Somewhere, a GPU flinches every time you open your terminal.'],
    [100_000_000_000, Number.MAX_SAFE_INTEGER, 6, 'Token Black Hole', 'You don\'t use the cloud. You keep the cloud in business.'],
  ] as const) {
    for (const total of [low, high]) {
      const identity = resolveAnnualLevel(total)
      assert.deepEqual(identity, { level, title, comment })
      assert.equal(annualLevelLabel(identity), `Lv.${level} · ${title}`)
    }
  }
})

test('totals that round to the same display number can have different levels', () => {
  assert.equal(formatReportNumber(999_999_999), formatReportNumber(1_000_000_000))
  assert.equal(resolveAnnualLevel(999_999_999)?.level, 2)
  assert.equal(resolveAnnualLevel(1_000_000_000)?.level, 3)
})

test('missing or invalid token counts have no annual level', () => {
  for (const value of [null, undefined, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(resolveAnnualLevel(value), null)
  }
})
