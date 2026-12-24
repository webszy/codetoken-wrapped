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

// A confirmed two-sentence letter occupies one sheet, even at the protocol limit.
// Fit the existing writing area using the same font metrics as the pen's mask.
export function planReceivedLetters(letters: CompanionLetter[], measure: (text: string, size: number) => string[], width: number): LetterLeaf[] {
  return letters.map((letter, index) => {
    const max = readingSize(width) - (/\p{Script=Han}/u.test(letter.message) ? 8 : 0)
    let size = max
    let lines = measure(letter.message, size)
    if (lines.length * size * 1.32 > 378) {
      let lo = 1
      let hi = max - 1
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2)
        const trial = measure(letter.message, mid)
        if (trial.length * mid * 1.32 <= 378) {
          size = mid
          lines = trial
          lo = mid + 1
        }
        else hi = mid - 1
      }
    }
    return { letter, lines, size, mode: index === 0 ? 'only' : 'last', count: 1, index: 0, offset: 0 }
  })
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

// Mark a visit even when reduced motion seeks straight to the end. Reflow and
// a return visit must not start an animation the reader already passed.
export function takeWritingPass(seen: Set<string>, personal: boolean, page: number, leaf?: LetterLeaf) {
  if (!leaf || (personal && page !== 3)) return false
  const cues: string[] = []
  if (leaf.mode === 'first' || leaf.mode === 'only') cues.push('body')
  if (leaf.mode === 'last' || leaf.mode === 'only') cues.push(leaf.letter.agent)
  const fresh = cues.every(cue => !seen.has(cue))
  for (const cue of cues) seen.add(cue)
  return fresh
}

// Keep the start of the current text visible when rotating a phone.
export function locateLeaf(leaves: LetterLeaf[], anchor: LetterLeaf) {
  return leaves.findLastIndex(leaf => leaf.letter.agent === anchor.letter.agent && leaf.offset <= anchor.offset) + 3
}
