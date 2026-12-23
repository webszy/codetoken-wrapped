import { createRenderer } from './renderer.js'

export type InkMode = 'first' | 'only' | 'continued' | 'last'
export interface InkAuthor {
  name: string
  mark: HTMLImageElement
  color: string
}

// The line width and glyph spacing come from CodeToken-Letter-Editor.html.
// Both pagination and pen tracking use the same measured advances.
const lineWidth = 603
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null
const closing = /^[，。？！、：；）】》」』’”…,.;:?!%\])]/u
const opening = /^[（【《「『“‘([]/u
const latin = /^[a-zA-Z0-9À-ž'’_-]/u

export function brush(size: number) {
  return size + 'px InkLatin, "Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "DFKai-SB", "LXGW WenKai", "HanziPen SC", "Songti SC", "Noto Serif CJK SC", "PingFang SC", "Microsoft YaHei", serif'
}

function createMeasure(size: number) {
  const meter = document.createElement('canvas').getContext('2d')!
  meter.font = brush(size)
  return (line: string) => {
    const chars = segmenter ? Array.from(segmenter.segment(line), it => it.segment) : Array.from(line)
    return chars.map((s) => {
      const spacing = latin.test(s) ? .011 : /^[，。！？、；：]/u.test(s) ? -.27 : .034
      const w = meter.measureText(s).width + size * spacing
      return { s, w, punct: closing.test(s) || opening.test(s) }
    })
  }
}

// Preserve word boundaries in both scripts. Prefer a balanced penultimate line
// over leaving a single word or ideograph at the end of a paragraph.
const words = segmenter ? new Intl.Segmenter('zh', { granularity: 'word' }) : null

export function measureLines(text: string, size: number): string[] {
  if (!text.trim()) return []
  const measure = createMeasure(size)
  const lines: string[] = []
  for (const paragraph of text.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').split('\n')) {
    const value = paragraph.trim()
    if (!value) {
      lines.push('')
      continue
    }
    const chars = measure(value)
    const starts = words && new Set(Array.from(words.segment(value), part => part.index))
    const parts: { s: string, w: number }[] = []
    let offset = 0
    for (const char of chars) {
      const tail = parts.at(-1)
      const join = (starts && !starts.has(offset)) || closing.test(char.s) || (tail && opening.test(tail.s.slice(-1)))
        || (tail && latin.test(tail.s) && latin.test(char.s))
      if (tail && join && tail.w + char.w <= lineWidth) {
        tail.s += char.s
        tail.w += char.w
      }
      else parts.push({ s: char.s, w: char.w })
      offset += char.s.length
    }

    const costs = new Float64Array(parts.length + 1)
    const breaks = new Uint32Array(parts.length)
    for (let i = parts.length - 1; i >= 0; i--) {
      costs[i] = Infinity
      let width = 0
      for (let j = i; j < parts.length; j++) {
        const part = parts[j]!
        width += part.w
        if (j > i && width > lineWidth) break
        const last = j === parts.length - 1
        if (!last && !part.s.trim()) continue
        const penalty = ((lineWidth - width) / lineWidth) ** 2 * (last ? .48 : 1)
        let next = j + 1
        while (next < parts.length && !parts[next]!.s.trim()) next++
        const candidate = 1 + penalty + costs[next]!
        if (candidate < costs[i]!) {
          costs[i] = candidate
          breaks[i] = next
        }
      }
    }
    for (let start = 0; start < parts.length; start = breaks[start]!) {
      lines.push(parts.slice(start, breaks[start]).map(part => part.s).join('').trim())
    }
  }
  return lines
}

/** Paint on a transparent 800 × 1000 logical sheet. The reader owns the playback clock. */
export function createInk(canvas: HTMLCanvasElement, margin = { top: 0, right: 0 }) {
  const renderer = createRenderer(canvas, margin)
  return {
    setup(lines: string[], size: number, mode: InkMode, author?: InkAuthor): number {
      const measure = createMeasure(size)
      return renderer.setup(lines.map(measure), size, brush(size), mode, author)
    },
    render(seconds: number): void {
      renderer.render(seconds)
    },
  }
}
