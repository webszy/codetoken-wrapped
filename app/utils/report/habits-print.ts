import type { LetterData, LetterPoint, LetterSeries } from './letter-data'
import { blue, cream, gold, type Print } from './stationery.ts'

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 })

export function part(point: LetterPoint) {
  if (point.value === null) return '—'
  if (point.share === null) return point.value === 0 ? '0' : '—'
  if (point.share > 0 && point.share < .001) return '<0.1%'
  if (point.share > .999 && point.share < 1) return '>99.9%'
  return percent.format(point.share)
}

function peak(series: LetterSeries, suffix = '') {
  if (!series.peaks.length) return '—'
  if (series.peaks.length > 1) return series.peaks.length + ' tied'
  return series.peaks[0]!.label + suffix
}

function maxValue(series: LetterSeries) {
  return Math.max(0, ...series.points.map(point => point.value ?? 0)) || 1
}

function breakdown(p: Print, title: string, series: LetterSeries, x: number) {
  p.label(title, x, 180, 32, gold, 'ReportItalic')
  p.flanks(x, 172, 63, 74)
  const rows = series.points.slice(0, 4)
  const height = 140 / Math.max(rows.length, 1)
  if (!rows.length) p.label('Unknown', x, 269, 28, blue)
  rows.forEach((point, i) => {
    const y = 198 + (i + .5) * height
    const color = series.peaks.includes(point) ? gold : blue
    p.label(point.label, x - 148, y + 7, 24, cream, 'Georgia', 0, 144, 'left')
    p.label(part(point), x + 148, y + 7, 24, color, 'Georgia', 0, 71, 'right')
    p.line(x + 5, y, x + 62, y, '#adc7d755', 2)
    if (point.share) {
      const end = x + 5 + 57 * point.share
      p.line(x + 5, y, end, y, color, 4)
      p.circle(end, y, 3.5, cream)
    }
  })
}

function clock(p: Print, hours: LetterSeries, x: number, y: number) {
  const { ctx, label, circle, line } = p
  for (const r of [53, 80, 104, 112]) circle(x, y, r, undefined, '#ebc88755')
  p.ticks(x, y, 109, 120, 6)
  hours.points.forEach((point, i) => {
    const a = Math.PI * i / 12
    const highest = hours.peaks.includes(point)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(a)
    if (point.value === null) label('?', 0, -64, 21, blue)
    else if (point.value === 0) circle(0, -59, 2, blue)
    else {
      const r = 55 + 49 * point.value / maxValue(hours)
      const color = highest ? '#ffdf8d' : i > 17 || i < 6 ? '#dea660' : '#89abc5'
      const path = new Path2D()
      path.arc(0, 0, 55, -1.66, -1.48)
      path.arc(0, 0, r, -1.48, -1.66, true)
      path.closePath()
      p.draw(path, p.gradient(0, -55, 0, -r, color + '72', color), color, .9)
      if (highest) p.star(0, -112, 9)
    }
    ctx.restore()
    if (i % 6 === 0) label(point.label, x + 134 * Math.sin(a), y - 131 * Math.cos(a) + 7, 20, blue, 'Georgia')
  })
  label(peak(hours, ':00'), x, y + 18, 32, cream, 'Georgia', 0, 84)
  label('Peak hour', x, y - 15, 21, gold, 'ReportItalic', 0, 76)
  line(x - 14, y + 31, x + 14, y + 31, gold)
}

function weekdays(p: Print, series: LetterSeries) {
  const highest = maxValue(series)
  const { label, line, star } = p
  const average = series.points[0]?.sampleDays !== undefined
  label(average ? 'Weekday · daily avg' : 'By weekday', 580, 402, 32, gold, 'ReportItalic', 0, 303)
  for (const y of [457, 513, 569]) line(427, y, 733, y, '#edcc8955')
  series.points.forEach((point, i) => {
    const x = 445 + i * 45
    const y = 569 - (point.value ?? 0) / highest * 113
    const high = series.peaks.includes(point)
    if (point.value) {
      const color = high ? '#ffda82' : '#9fbbd3'
      const shape = new Path2D()
      shape.rect(x - 8, y, 16, 569 - y)
      p.draw(shape, p.gradient(x, y, x, 569, color + 'ee', color + '30'), color, 1)
      line(x - 10, y, x + 10, y, color, 2)
      if (high) {
        p.wash(x, y - 13, 32, '#f7b96a45')
        star(x, y - 14, 8)
      }
    }
    else label(point.value === 0 ? '0' : '—', x, 554, 20, blue)
    label(point.label, x, 599, 24, high ? gold : cream, 'ReportSerif', 0, 40)
  })
  const best = series.peaks[0]
  const caption = best && (average
    ? peak(series) + ' · ' + (best.value! < .1 ? '<0.1' : compact.format(best.value!)) + ' / day'
    : peak(series) + '   ·   ' + part(best) + ' of tokens')
  label(caption ?? 'No peak recorded', 580, 640, 28, cream, 'ReportItalic', 0, 310)
}

function monthly(p: Print, series: LetterSeries) {
  const { label, line, circle, star } = p
  const high = series.peaks[0]
  const max = maxValue(series)
  const floor = 775
  label(series.points[0]?.monthState ? 'Observed by month' : 'By month', 73, 696, 32, gold, 'ReportItalic', 0, 180, 'left')
  label(high ? peak(series) + '   ·   ' + compact.format(max) + ' tokens' : 'No peak recorded', 729, 696, 28, cream, 'ReportItalic', 0, 350, 'right')
  line(70, floor, 730, floor, '#e8c98065')
  const dots = series.points.map((point, i) => ({
    x: 86 + i * 57, y: floor - (point.value ?? 0) / max * 52, point,
  }))
  const tint = p.gradient(0, floor - 66, 0, floor, '#ffe18d5e', '#dca86500')
  dots.forEach(({ x, y, point }, i) => {
    const prev = dots[i - 1]
    if (point.value !== null && prev && prev.point.value !== null) {
      const path = new Path2D()
      path.moveTo(prev.x, floor)
      path.lineTo(prev.x, prev.y)
      path.lineTo(x, y)
      path.lineTo(x, floor)
      p.draw(path, tint)
      line(prev.x, prev.y, x, y, gold, 2)
    }
  })
  dots.forEach(({ x, y, point }) => {
    const top = series.peaks.includes(point)
    if (point.value === null) label(point.monthState === 'future' ? '…' : '—', x, y - 9, 19, blue)
    else if (point.value === 0 && point.monthState) label('0', x, y - 9, 19, blue)
    else if (top) {
      p.wash(x, y, 26, '#ffcb74a0')
      star(x, y, 10)
    }
    else circle(x, y, 4, '#13283b', cream, 2)
    label(point.label, x, 803, 24, top ? gold : cream)
  })
}

export function habitsPrint(p: Print, data: LetterData) {
  const { label, star, flanks, line } = p
  const { agents, models, hours, weekdays: week, months } = data
  const partial = [agents, models, hours, week, months].some(s => s.partial)
  const limited = agents.points.length > 4 || models.points.length > 4
  label('Your Coding Habits', 400, 87, 58, cream, 'ReportItalic')
  for (const x of [122, 678]) star(x, 71, 9, gold)
  const { inputTokens, outputTokens, cachedReadTokens } = data.tokens
  const amount = (value: number | null) => value === null ? '—' : compact.format(value)
  label('Input  ' + amount(inputTokens), 166, 129, 25, cream, 'Georgia', 0, 172)
  label('(' + amount(cachedReadTokens) + ' cache reads)', 387, 129, 24, blue, 'ReportItalic', 0, 232)
  star(522, 121, 5, gold)
  label('Output  ' + amount(outputTokens), 636, 129, 25, cream, 'Georgia', 0, 191)
  breakdown(p, 'Agents', agents, 221)
  breakdown(p, 'Models', models, 580)
  for (const [start, end] of [[166, 341], [383, 645]] as const) {
    line(400, start, 400, end, p.gradient(0, start, 0, end, '#f5cc8800', '#f5cc8890', '#f5cc8800'))
  }
  for (const y of [357, 661]) {
    flanks(400, y, 22, 310)
    star(400, y, 7, gold)
  }
  clock(p, hours, 221, 499)
  weekdays(p, week)
  monthly(p, months)
  const gaps = Object.keys(data.unattributed)
  const coverage = [partial ? (data.personal ? 'Partial · observed tokens' : 'Partial data') : 'Tokens', data.timeZone]
  if (limited) coverage.push('Top four')
  if (gaps.length) coverage.push('Unattributed ' + gaps.join(' / '))
  label(coverage.join('   ·   '), 400, 845, 20, gold, 'Georgia', 1.6, 652)
  p.ctx.save()
  p.ctx.shadowColor = '#030913'
  p.ctx.shadowBlur = 6
  label(data.habit, 400, 882, 31, cream, 'ReportItalic', 0, 662)
  p.ctx.restore()
}

// Pointer coordinates are in the same 800 × 1000 space as the artwork.
// The exact table remains available through Details, including off-sheet rows.
export function observationAt(data: LetterData, x: number, y: number) {
  function pick(series: LetterSeries, index: number) {
    const point = series.points[index]
    if (!point) return
    let label = point.label + (series === data.hours ? ':00 ' + data.timeZone : '')
    if (point.monthState) label += ' · ' + point.monthState
    else if (point.sampleDays !== undefined) label += ' · daily avg (' + point.sampleDays + ' days)'
    return { label, point, partial: series.partial }
  }
  if (x < 48 || x > 752) return
  if (y >= 198 && y < 338) {
    const series = x < 400 ? data.agents : data.models
    return pick(series, Math.floor((y - 198) / 140 * Math.min(series.points.length, 4)))
  }
  if (y >= 357 && y <= 650 && x < 400) {
    if (Math.hypot(x - 221, y - 499) < 48) {
      if (data.hours.peaks.length !== 1) return
      return pick(data.hours, data.hours.points.indexOf(data.hours.peaks[0]!))
    }
    const angle = Math.atan2(x - 221, 499 - y)
    return pick(data.hours, (Math.round(angle * 12 / Math.PI) + 24) % 24)
  }
  if (y >= 422 && y <= 610) return pick(data.weekdays, Math.round((x - 445) / 45))
  if (y >= 700 && y <= 815) return pick(data.months, Math.round((x - 86) / 57))
}
