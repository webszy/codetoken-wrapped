// Reuse the launch compositor and the actual desktop recording for a photo post.
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { settings as S, words as W, jpg } from '../src/config.mjs'
import { createStarPoints, drawStars } from '../../../../app/utils/report/stars.ts'

if (!S.zh) throw new Error('Use npm run carousel:zh')
// Register the extra glyphs before draw.mjs prepares the in-memory CJK faces.
const copy = {
  said: '“再问最后一次。”',
  when: '你说这话，已经是',
  ago: '之前的事了。',
  billion: '10 亿 Token',
  peak: '我最烧 Token 的时候，',
  hour: '居然是下午 4 点。',
  zone: '上海时间',
  choose: '选好你的 AI 编程助手，',
  instruction: '把提示词发给它。',
  local: '在本地统计用量',
  online: '登录并确认上传后生成在线报告',
}
const demo = JSON.parse(readFileSync('recordings/demo.json', 'utf8'))
Object.assign(W, copy, { attribution: demo.nickname + '   ·   Codex   ·   ' + copy.zone })
const { c, canvas, setup, caption, brand, grad, glow, glint, cursor, layer } = await import('../src/draw.mjs')
const { rain, hook } = await import('../src/titles.mjs')
if (demo.billion !== '3.99' || demo.level !== 'AI Geek' || !demo.comment.includes('A billion tokens ago.'))
  throw Error('Review social captions for the new demo')
const dir = S.outputDir + '/carousel'
mkdirSync(dir, { recursive: true })
const files = []
const sheet = createCanvas(3 * 390 + 4 * 16, 2 * 488 + 3 * 16)
const ctx = sheet.getContext('2d')
ctx.fillStyle = '#10182c'
ctx.fillRect(0, 0, sheet.width, sheet.height)
ctx.imageSmoothingQuality = 'high'
function save(name) {
  const i = files.length
  const file = String(i + 1).padStart(2, '0') + '-' + name + '.png'
  writeFileSync(dir + '/' + file, canvas.toBuffer('image/png'))
  ctx.drawImage(canvas, 16 + (i % 3) * 406, 16 + Math.floor(i / 3) * 504, 390, 488)
  files.push(file)
}
const ice = () => grad(115, 650, 960, 705, '#89f5ff', '#adcaff', '#d1aaff', '#f7bcff')
const gold = () => grad(85, 650, 1000, 650, '#e4b776', '#fff2c4', '#ffe5ab', '#e9ac59')
const stars = createStarPoints(440)
const landscape = await loadImage('../../../app/assets/letter/observatory.webp')
function night(t, mountains = true) {
  setup()
  c.fillStyle = '#040c1c'
  c.fillRect(0, 0, 1080, 1350)
  if (mountains) c.drawImage(landscape, 0, 0, 1080, 1350)
  glow(550, 633, 835, 826, '#1c488460')
  drawStars(c, stars, 1080, mountains ? 1120 : 1350, t)
  glow(540, 565, 479, 546, '#0713289c')
}
function rule(y, width, tint) {
  const x = 540 - width / 2
  c.fillStyle = grad(x, y, x + width, y, tint + '00', tint + 'b3', tint + '00')
  c.fillRect(x, y, width, 1.8)
  glint(540, y, 15, tint)
}
const serif = (text, y, size, fill = '#fff0d0', w = 940) =>
  caption(text, y, size, { font: 'Serif', weight: 600, fill, w })
// Measure the whole mixed-script line. Skia's ink bounds may cover only the
// first run when the string alternates between Latin and Chinese.
function mixedLine(text, y, size, face, color, maxWidth) {
  c.save()
  c.font = size + 'px ' + face
  const w = c.measureText(text).width
  const bounds = c.measureText('编')
  c.translate(540, y)
  const ratio = Math.min(maxWidth / w, 1)
  c.scale(ratio, ratio)
  c.fillStyle = color
  c.fillText(text, -w / 2, (bounds.actualBoundingBoxAscent - bounds.actualBoundingBoxDescent) / 2)
  c.restore()
}

// 1. Same counter, orbit and digital rain as the video, plus context for a still.
setup()
rain(await loadImage(jpg('rain', 113)), 1.88)
hook(1.88, true)
caption(W.computer, 1140, 57, { weight: 500 })
save('tokens')

// 2. A Chinese reading of the official roast, in the report's landscape.
night(21.4)
caption('Lv.3 · ' + demo.level, 155, 67, { font: 'Italic', tracking: 0.01, fill: gold() })
rule(249, 680, '#ffd992')
serif(copy.said, 415, 103)
serif(copy.when, 596, 64, '#e2e9fb')
glow(540, 773, 483, 160, '#dfa84e19')
mixedLine(copy.billion, 764, 170, 'SerifSC', gold(), 890)
serif(copy.ago, 933, 67, '#e2e9fb')
save('roast')

// 3. Unaltered official annual card. Leave the portrait, English text and data intact.
setup()
c.imageSmoothingQuality = 'high'
c.drawImage(await loadImage('recordings/annual.png'), 0, 0, 1080, 1350)
save('report')

// 4. A close-up of the official activity clock. Source coordinates refer to
// the 800 x 1000 logical print. Fade only the surrounding page texture.
night(8.1, false)
serif(copy.peak, 165, 70)
serif(copy.hour, 289, 97, gold())
const habits = await loadImage('recordings/habits.png')
const detail = createCanvas(912, 768)
const dc = detail.getContext('2d')
dc.imageSmoothingQuality = 'high'
dc.drawImage(habits, 60 * 2, 360 * 2, 320 * 2, 280 * 2, 56, 34, 800, 700)
const mask = dc.createRadialGradient(456, 384, 345, 456, 384, 400)
mask.addColorStop(0, '#000')
mask.addColorStop(1, '#0000')
dc.globalCompositeOperation = 'destination-in'
dc.fillStyle = mask
dc.fillRect(0, 0, 912, 768)
const edge = dc.createLinearGradient(0, 34, 0, 734)
for (const [at, color] of [[0, '#0000'], [0.012, '#000'], [0.989, '#000'], [1, '#0000']])
  edge.addColorStop(at, color)
dc.fillStyle = edge
dc.fillRect(0, 0, 912, 768)
glow(540, 755, 698, 698, '#24538b56')
c.drawImage(detail, 84, 366)
rule(1163, 650, '#efcc8d')
mixedLine(W.attribution, 1233, 38, 'SubSC', '#c2cfe4', 920)
save('peak-hour')

// 5. Two crops from one desktop frame, keeping the website text in English.
setup()
rain(await loadImage(jpg('rain', 647)), 9.2)
brand(119, 39)
caption(copy.choose, 296, 74, { weight: 600 })
caption(copy.instruction, 407, 87, { weight: 700, fill: ice() })
const home = await loadImage(jpg('home', 685))
function feature(sx, sy, sw, sh, cy, w) {
  const h = w * sh / sw
  const view = createCanvas(w, Math.round(h))
  const k = view.getContext('2d')
  k.imageSmoothingQuality = 'high'
  k.drawImage(home, sx, sy, sw, sh, 0, 0, w, h)
  k.globalCompositeOperation = 'destination-in'
  for (const [a,b] of [[w,0],[0,h]]) {
    const fade = k.createLinearGradient(0, 0, a, b)
    const s = a ? 0.048 : 0.18
    for (const [p, col] of [[0,'#0000'],[s,'#000'],[1-s,'#000'],[1,'#0000']]) fade.addColorStop(p, col)
    k.fillStyle = fade
    k.fillRect(0, 0, w, h)
  }
  c.drawImage(view, (1080 - w) / 2, cy - h / 2)
}
feature(516, 74, 1212, 220, 628, 1040)
feature(838, 503, 650, 236, 864, 728)
cursor(699, 916, 0, [])
rule(1034, 650, '#a0d6ff')
caption(copy.local, 1120, 56, { weight: 600 })
caption(copy.online, 1205, 42, { weight: 500, fill: '#c4d4f6' })
save('prompt')

// 6. Use the site's physical envelope artwork as a visual invitation.
night(25.2, false)
brand(122, 39)
serif(W.question, 271, 70)
serif(W.burn, 381, 89, gold(), 962)
const envelope = await loadImage('../../../public/report/envelope.webp')
layer(1, () => {
  c.shadowBlur = 45
  c.shadowOffsetY = 34
  c.shadowColor = '#010615f2'
  c.drawImage(envelope, 105, 489, 870, 870 * envelope.height / envelope.width)
})
caption(W.get, 1111, 66, { weight: 700, fill: '#ffda85' })
caption(S.domain, 1220, 63, { weight: 700, tracking: -0.038, w: 924 })
save('challenge')
writeFileSync(S.outputDir + '/carousel-preview.jpg', sheet.toBuffer('image/jpeg', 96))
execFileSync('zip', ['-q', '-X', '-0', '../codetoken-wrapped-zh-CN-photos.zip', ...files], { cwd: dir })
