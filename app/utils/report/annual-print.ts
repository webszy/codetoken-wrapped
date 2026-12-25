import { annualLevelLabel } from './annual-level.ts'
import { formatReportNumber } from './format-number.ts'
import type { LetterData } from './letter-data'
import { blue, cream, gold, type Print } from './stationery.ts'

function printLevelComment({ ctx }: Print, comment: string, available: number) {
  const size = available < 455 ? 34 : 32
  const maxWidth = 550
  ctx.save()
  ctx.font = 'bold ' + size + 'px ReportSerif, Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = cream
  let lines = [comment]
  if (ctx.measureText(comment).width > maxWidth) {
    // Keep the punchline together when possible, otherwise balance the two lines by width.
    const spaces = [...comment.matchAll(/ /g)]
    const sentences = spaces.filter(({ index }) => /\."?$/.test(comment.slice(0, index)))
    let shortest = Infinity
    for (const { index } of sentences.length ? sentences : spaces) {
      const first = comment.slice(0, index)
      const second = comment.slice(index + 1)
      const widest = Math.max(ctx.measureText(first).width, ctx.measureText(second).width)
      if (widest < shortest) {
        shortest = widest
        lines = [first, second]
      }
    }
  }
  const start = lines.length === 1 ? 716 : 698
  lines.forEach((line, i) => ctx.fillText(line, 400, start + i * 36, maxWidth))
  ctx.restore()
}

export function annualPrint(p: Print, data: LetterData, nickname: string, avatar: HTMLImageElement | null, available: number) {
  const { ctx, label, circle, star, wash, line, flanks, gradient, foil } = p
  const { identity } = data
  p.constellation([[72, 202], [121, 167], [185, 187], [219, 157], [281, 134]])
  p.constellation([[524, 170], [577, 139], [631, 151], [666, 126], [722, 153]])
  for (const [x, y] of [[140, 119], [247, 212], [559, 231], [691, 245], [171, 659], [629, 659]] as const) {
    wash(x, y, 26, '#fdce733a')
    star(x, y, 9, gold)
  }

  label('YOUR ' + data.year, 400, 78, 28, gold, 'Georgia', 7)
  flanks(400, 68, 138, 104)
  wash(400, 175, 123, '#f6c67645')
  circle(400, 177, 74, undefined, '#ffcb7c66')
  p.ticks(400, 177, 61, 80, 10)
  circle(400, 177, 55, '#13243d', foil, 3)
  for (const x of [326, 474]) star(x, 177, 8, cream)
  ctx.save()
  ctx.beginPath()
  ctx.arc(400, 177, 51, 0, Math.PI * 2)
  ctx.clip()
  if (avatar) ctx.drawImage(avatar, 349, 126, 102, 102)
  else label(Array.from(nickname)[0] ?? '—', 400, 195, 54, cream, 'ReportSerif', 0, 80)
  ctx.restore()
  label(nickname, 400, 289, 49, cream, 'ReportSerif', .4, 426)
  wash(400, 400, 272, '#4583ad23')

  // Two engraved paths meet at the equinoxes. The orbits are decorative.
  for (const d of [-1, 1]) {
    const path = new Path2D()
    path.ellipse(400, 401, 333, 91, d * .117, 0, Math.PI * 2)
    p.draw(path, undefined, gradient(70, 0, 730, 0, '#ffdf94e6', '#ecc57744', '#ffd59228', '#f6c573d9'), 1.25)
    const x = 400 + d * 301
    wash(x, 401, 42, '#ffb34955')
    star(x, 401, 16, cream)
    circle(x, 401, 21, undefined, '#e9bc6955')
    circle(400 + d * 241, 367, 3.5, gold)
    star(400 + d * 180, 456, 6, gold)
  }
  label(data.partial ? 'OBSERVED TOKENS' : 'TOTAL TOKENS', 400, 357, 20, gold, 'Georgia', 4.5)
  const bright = gradient(0, 365, 0, 449, '#f8ce80', '#fff5cc', '#ffebba', '#efb65c')
  ctx.save()
  ctx.shadowColor = '#ffc56545'
  ctx.shadowBlur = 36
  label(formatReportNumber(data.totalTokens), 400, 438, 106, bright, 'ReportSerif', -1, 539)
  ctx.restore()
  const metrics = [
    ['Active days', data.activeDays], ['Longest streak', data.longestStreak], ['Sessions', data.sessions],
  ] as const
  metrics.forEach(([name, value], i) => {
    const x = 173 + i * 227
    label(formatReportNumber(value) + (i === 1 ? ' days' : ''), x, 549, 56, cream, 'ReportSerif', 0, 178)
    label(name, x, 592, 26, blue, 'Georgia', 0, 193)
    if (i) {
      line(x - 113, 517, x - 113, 591, gradient(0, 517, 0, 591, '#f6c37200', gold, '#f6c37200'))
      star(x - 113, 552, 4, gold)
    }
  })

  const levelY = 642
  let gap = 15
  if (identity) {
    const title = annualLevelLabel(identity)
    ctx.save()
    ctx.font = '39px ReportItalic, Georgia, serif'
    const { width, actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText(title)
    ctx.restore()
    gap = width / 2 + 22
    const baseline = levelY + (actualBoundingBoxAscent - actualBoundingBoxDescent) / 2
    label(title, 400, baseline, 39, gold, 'ReportItalic')
    printLevelComment(p, identity.comment, available)
  }
  flanks(400, levelY, gap, 350 - gap)
  if (data.observedRange) {
    const y = data.coverageNote ? 774 : 792
    label(`Observed ${data.observedRange.join(' – ')} · ${data.timeZone}`, 400, y, 19, blue, 'Georgia', 0, 630)
    if (data.coverageNote) {
      ctx.save()
      ctx.globalAlpha = .82
      data.coverageNote.forEach((text, i) => label(text, 400, y + 25 + i * 21, 18, blue, 'Georgia', 0, 590))
      ctx.restore()
    }
  }
}
