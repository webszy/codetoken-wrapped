import type { LetterData } from './letter-data'
import { blue, cream, gold, type Print } from './stationery'

export function numberLabel(value: number | null) {
  return value === null ? 'Unknown' : value.toLocaleString('en-US')
}

function badge(p: Print, x: number, name: string) {
  const { ctx, circle, foil, star, line } = p
  ctx.save()
  ctx.translate(x, 742)
  circle(0, 0, 31, '#10243e', foil, 1.8)
  circle(0, 0, 26.5, undefined, '#deb57499')
  for (const d of [-1, 1]) {
    star(31 * d, 0, 4, gold)
    circle(0, d * 30, 2, cream)
  }
  if (name === 'Night Owl') p.moon(0, 0, 17)
  if (name === 'Pathfinder') {
    circle(0, 0, 13, undefined, gold)
    ctx.save()
    ctx.rotate(.27)
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2)
      p.draw(new Path2D('M0 -22L5 0H-5Z'), gold)
      p.draw(new Path2D('M0 -22L5 0H0Z'), '#9c6334')
    }
    ctx.restore()
    circle(0, 0, 3, cream)
  }
  if (name === 'Steadfast') {
    p.draw(new Path2D('M-20 10L-10 -5L-6 1L2 -13L19 10ZM-6 1L-11 10M10 10L2 -13'), undefined, gold, 1.7)
    star(12, -10, 4)
    line(-10, 14, 11, 14, gold)
  }
  p.label(name, 0, 61, 27, cream, 'ReportSerif', .5, 198)
  ctx.restore()
}

export function annualPrint(p: Print, data: LetterData, nickname: string, avatar: HTMLImageElement | null) {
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
  label(data.partial ? 'OBSERVED TOKENS' : 'TOTAL TOKENS', 400, 367, 20, gold, 'Georgia', 4.5)
  const bright = gradient(0, 365, 0, 449, '#f8ce80', '#fff5cc', '#ffebba', '#efb65c')
  ctx.save()
  ctx.shadowColor = '#ffc56545'
  ctx.shadowBlur = 36
  label(numberLabel(data.totalTokens), 400, 438, 106, bright, 'ReportSerif', -1, 539)
  ctx.restore()
  const metrics = [
    ['Active days', data.activeDays], ['Longest streak', data.longestStreak], ['Sessions', data.sessions],
  ] as const
  metrics.forEach(([name, value], i) => {
    const x = 173 + i * 227
    label(numberLabel(value) + (i === 1 ? ' days' : ''), x, 549, 56, cream, 'ReportSerif', 0, 178)
    label(name, x, 592, 26, blue, 'Georgia', 0, 193)
    if (i) {
      line(x - 113, 517, x - 113, 591, gradient(0, 517, 0, 591, '#f6c37200', gold, '#f6c37200'))
      star(x - 113, 552, 4, gold)
    }
  })

  if (identity) {
    label('LEVEL ' + String(identity.level).padStart(2, '0'), 400, 637, 20, gold, 'Georgia', 4)
    flanks(400, 629, 98, 175)
    label(identity.title, 400, 694, 61, foil, 'ReportItalic', .6)
    identity.badges.forEach((name, i, all) => badge(p, 400 + 217 * (i - (all.length - 1) / 2), name))
  }
  else {
    flanks(400, 642, 15, 204)
    const assessment = data.personal ? 'Level, title & badges · Not rated' : 'No rank awarded'
    label(data.partial && !data.personal ? 'Partial year · observed activity only' : assessment, 400, 708, 39, gold, 'ReportItalic')
  }
  if (data.observedRange) {
    label(`Observed ${data.observedRange.join(' – ')} · ${data.timeZone}`, 400, 778, 21, blue, 'Georgia', 0, 630)
  }
}
