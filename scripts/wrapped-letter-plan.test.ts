import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { CompanionLetter } from '../app/utils/report/companions.ts'
import { locateLeaf, planLetters, readingSize } from '../app/utils/report/letter-plan.ts'

function letter(agent: CompanionLetter['agent'], message: string): CompanionLetter {
  return { agent, message, date: '2026-12-31' }
}

const rows = (text: string) => text.split('\n')
const visible = (text: string) => text.replace(/\s/g, '')

// Deterministic stand-in for the editor's font measurement. A larger font both
// wraps a line earlier and reduces the number of lines that fit on the sheet.
function measure(text: string, size: number) {
  const capacity = Math.floor(600 / size)
  return rows(text).flatMap((paragraph) => {
    if (!paragraph) return ['']
    const lines: string[] = []
    const chars = Array.from(paragraph)
    for (let i = 0; i < chars.length; i += capacity) lines.push(chars.slice(i, i + capacity).join(''))
    return lines
  })
}

test('blank letters consume neither a page nor the first handwriting pass', () => {
  const blank = letter('codex', ' \r\n\t　')
  assert.deepEqual(planLetters([], () => assert.fail(), 600), [])
  assert.deepEqual(planLetters([blank], () => assert.fail(), 320), [])
  const leaves = planLetters([blank, letter('claude', 'Hello.'), letter('grok', '晚安。')], rows, 420)
  assert.deepEqual(leaves.map(p => [p.letter.agent, p.mode, p.offset]), [
    ['claude', 'only', 0], ['grok', 'last', 0],
  ])
})

test('four authors keep their supplied order with one writing pass and one closing sheet each', () => {
  const letters = [
    letter('grok', 'A line.\n'.repeat(13)),
    letter('antigravity', 'Hello.'),
    letter('codex', '明年见。\n'.repeat(8)),
    letter('claude', 'Goodnight.'),
  ]
  const leaves = planLetters(letters, rows, 600)
  assert.deepEqual(leaves.map(p => [p.letter.agent, p.index, p.count, p.mode]), [
    ['grok', 0, 3, 'first'],
    ['grok', 1, 3, 'continued'],
    ['grok', 2, 3, 'last'],
    ['antigravity', 0, 1, 'last'],
    ['codex', 0, 2, 'continued'],
    ['codex', 1, 2, 'last'],
    ['claude', 0, 1, 'last'],
  ])
})

const longLetters = [
  letter('codex', 'Dear Rowan,\r\n\r\n' + 'One more line, then home.\n\n'.repeat(17)),
  letter('claude', '写给 Rowan，\n\n' + '星光落在键盘上，你的草稿还在。🌙\n\n'.repeat(24)),
]

test('desktop and phone plans retain every character of long English and Chinese letters', () => {
  assert.deepEqual([329, 330, 454, 455].map(readingSize), [54, 49, 49, 44])
  for (const width of [320, 390, 600]) {
    const leaves = planLetters(longLetters, measure, width)
    for (const author of longLetters) {
      const pages = leaves.filter(p => p.letter.agent === author.agent)
      assert.ok(pages.length > 1)
      let body = ''
      for (const [index, page] of pages.entries()) {
        assert.equal(page.index, index)
        assert.equal(page.count, pages.length)
        assert.equal(page.size, readingSize(width) - (author.agent === 'claude' ? 8 : 0))
        assert.equal(page.offset, body.length)
        const content = visible(page.lines.join(''))
        assert.ok(content.length > 0)
        body += content
      }
      assert.equal(body, visible(author.message))
    }
  }
})

test('locateLeaf keeps the same author and text in view across phone rotation in both directions', () => {
  const wide = planLetters(longLetters, measure, 600)
  const phone = planLetters(longLetters, measure, 320)
  assert.ok(phone.length > wide.length)
  assert.equal(locateLeaf(phone, wide[0]!), 3)
  for (const [before, after] of [[wide, phone], [phone, wide]] as const) {
    for (const anchor of before) {
      const pageNumber = locateLeaf(after, anchor)
      const target = after[pageNumber - 3]!
      assert.equal(target.letter.agent, anchor.letter.agent)
      assert.ok(target.offset <= anchor.offset)
      assert.ok(anchor.offset < target.offset + visible(target.lines.join('')).length)
    }
  }
})
