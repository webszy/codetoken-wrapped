import type { InkAuthor } from './ink'
import type { LetterLeaf } from './letter-plan'
import { cream, gold, type Print } from './stationery'

const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })

export function letterhead(p: Print, leaf: LetterLeaf, author: InkAuthor) {
  const { circle, star, label, flanks, wash, ctx } = p
  const { color, name, mark } = author
  const { index, count, letter } = leaf
  const stars = {
    codex: [162, 91, 119, 84, 114],
    claude: [106, 148, 79, 126, 93],
    antigravity: [141, 72, 143, 125, 87],
    grok: [154, 134, 76, 115, 135],
  }[letter.agent]
  p.constellation(stars.map((y, i) => [78 + i * 46, y]))
  p.constellation(stars.map((y, i) => [542 + i * 45, 224 - y + i * 5]))
  wash(400, 106, 216, color + '28')
  flanks(400, 107, 87, 129)
  for (const r of [47, 69, 74]) circle(400, 107, r, undefined, r === 69 ? color : '#cba265c0')
  p.ticks(400, 107, 52, 80, 13)
  circle(400, 107, 44, p.gradient(392, 67, 392, 148, color + '80', '#17263799', '#07142bdb'), gold)
  wash(400, 107, 42, color + '2f')
  ctx.save()
  ctx.shadowBlur = 10
  ctx.shadowColor = '#060f21'
  ctx.drawImage(mark, 370, 77, 60, 60)
  ctx.restore()
  for (const x of [326, 474]) star(x, 107, 8, cream)
  for (const y of [33, 181]) star(400, y, 7, gold)
  label('A Letter from ' + name, 400, 238, 54, cream, 'ReportItalic', 0, 628)
  if (count > 1) {
    const position = String(index + 1) + ' / ' + count
    label(position, 670, 193, 21, gold, 'Georgia', 1.5, 96)
  }
  if (index + 1 === count) {
    const wide = letter.agent === 'antigravity'
    label(dates.format(new Date(letter.date)), wide ? 161 : 181, 715, 29, gold, 'ReportItalic', 0, wide ? 181 : 207)
  }
  else {
    flanks(400, 703, 46, 128)
    star(400, 703, 14, gold)
    star(377, 703, 4, gold)
    star(423, 703, 4, gold)
  }
}
