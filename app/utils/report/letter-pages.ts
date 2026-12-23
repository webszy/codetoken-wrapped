// Keep the editor's 378-unit writing area, line spacing and nine-line ceiling.
// Measurement is injected so the reader can wait for InkLatin before wrapping.
export function paginateLetter(
  message: string,
  measure: (text: string, size: number) => string[],
  size = 44,
): string[][] {
  if (!message.trim()) return []
  if (!Number.isFinite(size) || size <= 0) throw new RangeError('Invalid letter font size')
  const capacity = Math.max(1, Math.min(9, Math.floor(378 / (size * 1.32))))
  const text = message.trim().replace(/\r\n?/g, '\n')
  const lines: string[] = []
  for (const line of measure(text, size)) {
    if (line.trim()) lines.push(line)
    else if (lines.at(-1)) lines.push('')
  }

  // Work backwards so even long letters can balance the last two sheets.
  // At most nine possible breaks per line. Prefer longer first sheets on ties.
  const cost = new Float64Array(lines.length + 1)
  const breaks = new Uint32Array(lines.length)
  const sheetCost = capacity ** 2
  for (let start = lines.length - 1; start >= 0; start--) {
    if (!lines[start]) {
      cost[start] = cost[start + 1]!
      continue
    }
    cost[start] = Infinity
    for (let end = Math.min(lines.length, start + capacity); end > start; end--) {
      if (!lines[end - 1]) continue
      const unused = capacity - (end - start)
      const orphan = end === start + 1 ? sheetCost : 0
      const splitParagraph = lines[end] ? sheetCost / 2 : 0
      const candidate = sheetCost + unused ** 2 + orphan + splitParagraph + cost[end]!
      if (candidate < cost[start]!) {
        cost[start] = candidate
        breaks[start] = end
      }
    }
  }

  const pages: string[][] = []
  for (let start = 0; start < lines.length;) {
    if (!lines[start]) {
      start++
      continue
    }
    const end = breaks[start]!
    pages.push(lines.slice(start, end))
    start = end
  }
  return pages
}
