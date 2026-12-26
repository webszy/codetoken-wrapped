import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { settings as S, times as T } from '../src/config.mjs'

mkdirSync('previews', { recursive: true })
// These are in/out points from the two original Sound recordings, in seconds.
const cuts = {
  counter: [0, 0.835],
  click: [1.529, 1.67],
  tap: [2.416, 2.52],
  double: [4.24, 4.56],
  confirm: [5.275, 5.59],
  impact: [6.696, 8.46],
  slam: [6.835, 8.46],
  glass: [8.505, 9.32],
}
const cues = [
  ['counter', 0, -13],
  ['impact', T.lock - 0.18, -4],
  ['tap', T.twist, -6],
  ['double', T.joke, 0],
  ['glass', T.home, -4],
  ...T.switch.map((t, i) => [i % 2 ? 'tap' : 'click', t - 0.014, -7]),
  ['click', T.copy - 0.014, -5],
  ['tap', T.agree - 0.014, -6],
  ['confirm', T.agree + 0.123, -1],
  ['tap', T.demo - 0.075, -6],
  ['click', T.unseal + 0.49, -9],
  ['slam', T.reveal - 0.032, -3],
  ['glass', T.reveal + 0.4, 0],
  ['impact', T.full - 0.18, -11],
  ['glass', T.domain - 0.02, -2],
  ['impact', T.domain - 0.18, -7],
]
// Stretch only the non-tonal riser. Leave nine frames of air before the
// first full-band attack, when the card fills the frame and the number shines.
const sweepStart = 13.64
const sweepEnd = 14.46
const attack = 14.93
const gap = 0.15
const sweepLength = T.reveal - gap - sweepStart
const sweepRate = Math.round((48000 * (sweepEnd - sweepStart)) / sweepLength)
const preroll = 0.04
const delay = (seconds) => 'adelay=' + Math.round(seconds * 48000) + 'S:all=1'
const filters = [
  `[0:a]atrim=end=${sweepStart + 0.04},afade=t=out:st=${sweepStart}:d=0.04[intro]`,
  `[0:a]atrim=start=${sweepStart}:end=${sweepEnd + 0.03},asetpts=PTS-STARTPTS,` +
    `asetrate=${sweepRate},aresample=48000,afade=t=in:d=0.04,` +
    `afade=t=out:st=${sweepLength - 0.015}:d=0.015,${delay(sweepStart)}[sweep]`,
  `[0:a]atrim=start=${attack - preroll},asetpts=PTS-STARTPTS,afade=t=in:d=0.012,` +
    `equalizer=f=4900:t=q:w=0.85:g=-1.65,${delay(T.reveal - preroll)},asplit=2[drop][ring]`,
  '[ring]afade=t=in:st=23.52:d=0.12,highpass=f=230,lowpass=f=5400,adelay=235:all=1,aecho=0.8:0.33:235|470|705|940|1175|1410:0.65|0.45|0.32|0.2|0.13|0.07[tail]',
]
const inputs = ['[intro]', '[sweep]', '[drop]', '[tail]']
for (const [i, [name, when, db]] of cues.entries()) {
  const [a, b] = cuts[name]
  const fade = Math.min(0.04, (b - a) / 6)
  filters.push(
    '[1:a]atrim=start=' +
      a +
      ':end=' +
      b +
      ',asetpts=PTS-STARTPTS,afade=t=in:d=0.003,afade=t=out:st=' +
      (b - a - fade) +
      ':d=' +
      fade +
      ',volume=' +
      db +
      'dB,' +
      delay(when) +
      '[cue' +
      i +
      ']',
  )
  inputs.push('[cue' + i + ']')
}
filters.push(
  inputs.join('') +
    'amix=inputs=' +
    inputs.length +
    ':normalize=0,highpass=f=25,lowpass=f=16800,apad,atrim=duration=' +
    S.duration +
    ',afade=t=out:st=' +
    (S.duration - 0.48) +
    ':d=0.47[m]',
)
function render(effect, output) {
  const args = [
    '-y',
    '-hide_banner',
    '-nostats',
    '-i',
    S.music,
    '-i',
    S.sounds,
    '-filter_complex',
    filters.join(';') + ';[m]' + effect + '[out]',
    '-map',
    '[out]',
    '-ar',
    '48000',
    ...output,
  ]
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8' })
  if (r.status) throw Error(r.stderr)
  return r.stderr
}
const norm = 'loudnorm=I=-14:LRA=9:TP=-1.8:print_format=json'
const levels = JSON.parse(render(norm, ['-f', 'null', '-']).match(/\{\s*"input_i"[^}]+\}/)[0])
const measure =
  ':measured_I=' +
  levels.input_i +
  ':measured_LRA=' +
  levels.input_lra +
  ':measured_TP=' +
  levels.input_tp +
  ':measured_thresh=' +
  levels.input_thresh +
  ':offset=' +
  levels.target_offset +
  ':linear=true'
console.log(
  render(norm + measure, ['-c:a', 'pcm_s24le', 'previews/final-mix.wav'])
    .split('[Parsed_loudnorm')
    .pop(),
)
