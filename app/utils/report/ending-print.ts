import type { InkAuthor } from './ink'
import { cream, gold, type Print } from './stationery'

// Folded miniatures for the closing illustration, in the order the letters arrived.
function miniature(p: Print, writer: InkAuthor, index: number, count: number) {
  const { ctx, line, draw, circle, gradient, star } = p
  ctx.save()
  ctx.translate(400, 780)
  const position = index - (count - 1) / 2
  ctx.rotate(position * .31)
  ctx.translate(0, -442)
  if (count === 4) ctx.scale(.94, .94)
  if (count === 1) ctx.scale(1.16, 1.16)
  ctx.shadowColor = '#020810e0'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 12
  ctx.fillStyle = gradient(0, -62, 0, 62, '#111e37', '#253957')
  ctx.fillRect(-90, -62, 180, 124)
  ctx.shadowOffsetY = 0
  ctx.shadowBlur = 0
  const foil = gradient(-90, -62, 90, 62, '#98622c', cream, '#96734e', gold)
  draw(new Path2D('M-90 62L0 -16L90 62Z'), gradient(0, 0, 0, 62, '#071327', writer.color + '4a'), foil)
  ctx.shadowColor = '#020713'
  ctx.shadowBlur = 9
  draw(new Path2D('M-90 -62L-7 15Q0 21 7 15L90 -62Z'), gradient(0, -58, 0, 8, writer.color + '70', '#18283e'), foil, 1.5)
  ctx.shadowBlur = 0
  ctx.strokeStyle = foil
  ctx.strokeRect(-90, -62, 180, 124)
  ctx.lineWidth = .8
  ctx.strokeRect(-85, -57, 170, 114)
  for (const x of [-79, 79]) {
    for (const y of [-51, 51]) star(x, y, 4, gold)
  }
  for (const d of [-1, 1]) line(33 * d, 0, 48 * d, 0, gold)
  circle(0, 0, 30, '#101928', foil, 2)
  circle(0, 0, 26, gradient(-13, -23, 7, 30, writer.color + 'aa', '#172334'), writer.color)
  ctx.drawImage(writer.mark, -18, -18, 36, 36)
  ctx.restore()
}

export function endingPrint(p: Print, year: number, authors: InkAuthor[]) {
  const { line, label, star, circle, wash, flanks, foil } = p
  wash(400, 300, 380, '#d38f4329')
  for (const side of [-1, 1]) {
    p.constellation([[400 + side * 289, 136], [400 + side * 245, 105], [400 + side * 194, 148], [400 + side * 146, 112]])
    p.constellation([[400 + side * 190, 382], [400 + side * 227, 417], [400 + side * 307, 394]])
  }
  for (const r of [76, 93, 142, 147]) circle(400, 247, r, undefined, '#edc88287')
  p.ticks(400, 247, 99, 120, 25)
  for (let i = 0; i < 64; i++) {
    const angle = i * Math.PI / 32
    const r = 147 + 65 * Math.sin(i * 27) ** 4
    const dx = Math.sin(angle)
    const dy = Math.cos(angle)
    line(400 + dx * 147, 247 + dy * 147, 400 + dx * r, 247 + dy * r, '#f5cb8159')
    circle(400 + dx * r, 247 + dy * r, 1.6, gold)
  }
  wash(400, 217, 136, '#ffc26550')
  p.moon(400, 226, 56)
  for (const x of [105, 695]) {
    wash(x, 245, 40, '#ffcd7061')
    star(x, 245, 14)
  }
  authors.forEach((author, i) => miniature(p, author, i, authors.length))
  flanks(400, 474, 19, 250)
  star(400, 474, 9, gold)
  label('That was my ' + year + '.', 400, 552, 73, cream)
  label('What about yours?', 400, 640, 87, foil, 'ReportItalic', 0, 678)
  flanks(400, 729, 233, 84)
  label('CodeToken Leaderboard  ·  Coming Soon', 400, 737, 29, gold, 'Georgia', .6, 440)
}
