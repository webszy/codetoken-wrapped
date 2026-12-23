import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paginateLetter } from '../app/utils/report/letter-pages.ts'

const rows = (text: string) => text.split('\n')
const numbered = (length: number) => Array.from({ length }, (_, i) => String(i + 1)).join('\n')

test('blank messages need no measurement or letter page', () => {
  assert.deepEqual(paginateLetter(' \t \n\r\n', () => assert.fail()), [])
  assert.deepEqual(paginateLetter('unmeasurable', () => [' ', '']), [])
})

test('short messages and exact fits have no continuation or trailing blank', () => {
  assert.deepEqual(paginateLetter('   Dear Ada,\r\n\r\n新年快乐。  ', rows), [['Dear Ada,', '', '新年快乐。']])
  assert.deepEqual(paginateLetter(numbered(6), rows), [rows(numbered(6))])
  assert.deepEqual(paginateLetter(numbered(12), rows).map(page => page.length), [6, 6])
})

test('page capacity follows font size and actual measured lines, keeping graphemes intact', () => {
  const message = '晚安，Alex 👩🏽‍💻'
  const measure = (text: string, size: number) => {
    assert.equal(text, message)
    assert.equal(size, 53)
    return ['晚', '安，', 'A', 'l', 'e', 'x 👩🏽‍💻']
  }
  const pages = paginateLetter(message, measure, 53)
  assert.deepEqual(pages.map(page => page.length), [3, 3])
  assert.equal(pages.flat().join(''), message)
})

test('prefer paragraph breaks, suppress blank edges and balance a lone final line', () => {
  assert.deepEqual(paginateLetter(numbered(7), rows).map(page => page.length), [4, 3])
  assert.deepEqual(paginateLetter(numbered(13), rows).map(page => page.length), [5, 4, 4])
  assert.deepEqual(paginateLetter(numbered(5) + '\n\n\n\nA\nB', rows), [rows(numbered(5)), ['A', 'B']])
  assert.deepEqual(paginateLetter('1\n\n\n\n\n2', rows), [['1', '', '2']])
})

test('long letters keep every measured line in reading order across sizes', () => {
  const message = numbered(7500)
  for (const size of [28, 38, 44, 53]) {
    const pages = paginateLetter(message, rows, size)
    assert.deepEqual(pages.flat(), rows(message))
    assert.ok(pages.every(page => page.length >= 2 && page.length <= Math.min(9, 378 / (size * 1.32))))
  }
})
