import type { CompanionLetter } from './companions'
import type { InkMode } from './ink'
import { paginateLetter } from './letter-pages.ts'

export interface LetterLeaf {
  letter: CompanionLetter
  lines: string[]
  size: number
  index: number
  count: number
  mode: InkMode
  // Position in the message, stable across line wrapping and paragraph spacing.
  offset: number
}

export function readingSize(width: number) {
  return width < 330 ? 54 : width < 455 ? 49 : 44
}

export function planLetters(letters: CompanionLetter[], measure: (text: string, size: number) => string[], width: number) {
  const leaves: LetterLeaf[] = []
  for (const letter of letters) {
    const size = readingSize(width) - (/\p{Script=Han}/u.test(letter.message) ? 8 : 0)
    const pages = paginateLetter(letter.message, measure, size)
    let offset = 0
    pages.forEach((lines, index) => {
      const last = index === pages.length - 1
      const mode = leaves.length === 0 ? (last ? 'only' : 'first') : (last ? 'last' : 'continued')
      leaves.push({ letter, lines, size, index, count: pages.length, mode, offset })
      offset += lines.join('').replace(/\s/g, '').length
    })
  }
  return leaves
}

// Keep the start of the current text visible when rotating a phone.
export function locateLeaf(leaves: LetterLeaf[], anchor: LetterLeaf) {
  return leaves.findLastIndex(leaf => leaf.letter.agent === anchor.letter.agent && leaf.offset <= anchor.offset) + 3
}
