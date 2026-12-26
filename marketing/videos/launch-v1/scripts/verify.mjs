import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { settings as S } from '../src/config.mjs'

const base = join(S.outputDir, S.file)
const file = base + '.mp4'
const required = [0.5, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24]

function run(program, args) {
  const result = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 16 * 1024 ** 2 })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr.slice(-2500))
  return result
}

// Read top-level MP4 boxes, so incidental bytes in video data cannot pass the faststart check.
function topLevelBoxes() {
  const data = readFileSync(file)
  const types = []
  for (let i = 0; i < data.length; ) {
    const size = data.readUInt32BE(i)
    const bytes = size === 1 ? Number(data.readBigUInt64BE(i + 8)) : size || data.length - i
    if (bytes < 8 || bytes > data.length - i) throw new Error('Invalid MP4 box at byte ' + i)
    types.push(data.toString('ascii', i + 4, i + 8))
    i += bytes
  }
  return types
}

function fraction(value) {
  const [n, d] = value.split('/').map(Number)
  return n / d
}

const { streams, format } = JSON.parse(
  run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).stdout,
)
const video = streams.find((s) => s.codec_type === 'video')
const audio = streams.find((s) => s.codec_type === 'audio')
if (!video || !audio) throw new Error('Missing audio or video stream')
const fps = fraction(video.avg_frame_rate)
const duration = Number(video.duration)
const extra = process.env.EXTRA_TIMES?.split(',').map(Number) ?? [
  S.zh ? 14.59 : 6.6,
  9.21,
  11.45,
  12.5,
  13,
  23.12,
  Math.max(24.5, duration - 0.5),
]
const times = [...new Set([...required, ...extra])].sort((a, b) => a - b)
const frames = times.map((t) => Math.round(t * fps))
if (times.length !== 20 || new Set(frames).size !== 20 || !times.every((t) => t >= 0 && t < duration)) {
  throw new Error('Set EXTRA_TIMES to seven additional distinct timestamps in the film')
}

// Decode each stream once. Check full-resolution checksums and black levels, and measure
// near-still motion separately on area-averaged luma to reduce codec noise.
for (const dir of ['desktop', 'mobile']) mkdirSync(join(S.previewDir, dir), { recursive: true })
const stills = (dir) => [
  '-map',
  '[' + dir + ']',
  '-fps_mode',
  'passthrough',
  '-compression_level',
  '3',
  '-pix_fmt',
  'rgb24',
  join(S.previewDir, dir, '%02d.png'),
]
const graph = [
  '[0:v:0]blackframe=amount=99:threshold=22,showinfo,split[full][small]',
  "[full]select='" + frames.map((n) => 'eq(n,' + n + ')').join('+') + "',split[desktop][thumb]",
  '[thumb]scale=390:-2:flags=lanczos,setsar=1[mobile]',
  '[small]scale=360:-2:flags=area,signalstats,metadata=mode=print:key=lavfi.signalstats.YDIF:file=-[motion]',
].join(';')
const { stdout, stderr } = run('ffmpeg', [
  '-y',
  '-nostdin',
  '-nostats',
  '-hide_banner',
  '-xerror',
  '-err_detect',
  'explode',
  '-i',
  file,
  '-filter_complex',
  graph,
  '-map',
  '[motion]',
  '-f',
  'null',
  '-',
  ...stills('desktop'),
  ...stills('mobile'),
])
// FFmpeg can interleave partial showinfo and ashowinfo lines on shared stderr.
const { stderr: audioLog } = run('ffmpeg', [
  '-nostdin', '-nostats', '-hide_banner', '-xerror', '-err_detect', 'explode',
  '-i', file,
  '-map',
  '0:a:0',
  '-af',
  'asettb=1/sr,ashowinfo,silencedetect=n=-60dB:d=0.3,loudnorm=I=-14:TP=-1:print_format=json',
  '-f',
  'null',
  '-',
])
const decoded = [...stderr.matchAll(/Parsed_showinfo_.*?pts:\s*(-?\d+).*?checksum:(\w+)/g)]
const samples = [...audioLog.matchAll(/Parsed_ashowinfo_.*?pts:\s*(-?\d+).*?nb_samples:(\d+)/g)]
const movement = [...stdout.matchAll(/YDIF=([\d.e+-]+)/g)].map((m) => Number(m[1]))
const black = [...stderr.matchAll(/frame:(\d+) pblack:/g)].map((m) => Number(m[1]))
const loudness = JSON.parse(audioLog.match(/\{\s*"input_i"[^}]+\}/)?.[0] ?? '{}')
const boxes = topLevelBoxes()
const videoTime = fraction(video.time_base)
const badVideoPTS = decoded.filter(
  (m, i) => i > 0 && Math.abs((m[1] - decoded[i - 1][1]) * videoTime - 1 / fps) > 0.0001,
)
const badAudioPTS = samples.filter((m, i) => i > 0 && m[1] - samples[i - 1][1] !== Number(samples[i - 1][2]))

function repeats(matches) {
  let consecutive = 0
  let longest = 0
  const indices = []
  for (let i = 1; i < decoded.length; i++) {
    if (matches(i)) {
      indices.push(i)
      longest = Math.max(longest, ++consecutive)
    } else consecutive = 0
  }
  return { count: indices.length, longest, frameNumbers: indices }
}
const exact = repeats((i) => decoded[i][2] === decoded[i - 1][2])
const quietMotion = repeats((i) => movement[i] < 0.02)
const startGap = Math.abs(audio.start_time - video.start_time)
const endGap = Math.abs(
  Number(audio.start_time) + Number(audio.duration) - Number(video.start_time) - duration,
)
const decodedAudioSeconds = samples.reduce((n, m) => n + Number(m[2]), 0) / Number(audio.sample_rate)
const lufs = Number(loudness.input_i)
const peak = Number(loudness.input_tp)
const checks = {
  mp4: format.format_name.split(',').includes('mp4'),
  faststart: boxes.includes('moov') && boxes.indexOf('moov') < boxes.indexOf('mdat'),
  dimensions:
    video.width === 1080 && video.height === 1350 && ['4:5', undefined].includes(video.display_aspect_ratio),
  duration: duration >= 23 && duration <= 28,
  videoFormat: video.codec_name === 'h264' && video.pix_fmt === 'yuv420p',
  audioFormat:
    audio.codec_name === 'aac' && Number(audio.sample_rate) === 48000 && Number(audio.bit_rate) >= 192000,
  fullDecode:
    decoded.length === Number(video.nb_frames) &&
    decoded.length === Math.round(duration * fps) &&
    movement.length === decoded.length &&
    Math.abs(decodedAudioSeconds - audio.duration) <= 1024 / audio.sample_rate,
  constant60: fps === 60 && badVideoPTS.length === 0,
  avTimestamps: startGap < 1 / fps && endGap <= 1024 / audio.sample_rate && badAudioPTS.length === 0,
  noBlackFrames: black.length === 0,
  noSustainedRepeats: exact.longest < 3 && exact.count / decoded.length < 0.01,
  targetLoudness: Math.abs(lufs + 14) <= 1,
  truePeak: Number.isFinite(peak) && peak <= -1,
}
const report = {
  file,
  bytes: Number(format.size),
  duration: Number(format.duration),
  boxes,
  video: {
    codec: video.codec_name,
    profile: video.profile,
    level: video.level,
    pixelFormat: video.pix_fmt,
    width: video.width,
    height: video.height,
    aspect: video.display_aspect_ratio,
    bitRate: Number(video.bit_rate),
    fps,
    duration,
    decodedFrames: decoded.length,
    timeDiscontinuities: badVideoPTS.length,
    blackFramesAt99PercentBelowY22: black,
    exactRepeats: exact,
    lowMotionAtMeanLumaDeltaBelow002: quietMotion,
  },
  audio: {
    codec: audio.codec_name,
    profile: audio.profile,
    sampleRate: Number(audio.sample_rate),
    channels: audio.channels,
    bitRate: Number(audio.bit_rate),
    integratedLUFS: lufs,
    truePeakDBTP: peak,
    loudnessRangeLU: Number(loudness.input_lra),
    duration: Number(audio.duration),
    decodedAudioSeconds,
    timeDiscontinuities: badAudioPTS.length,
    silenceBelowMinus60dBOver300ms: [...audioLog.matchAll(/silence_(start|end): ([\d.]+)/g)].map((m) => [
      m[1],
      Number(m[2]),
    ]),
  },
  avStartGapSeconds: startGap,
  avEndGapSeconds: endGap,
  keyframesSeconds: times,
  checks,
  manualReview:
    'Timestamps check stream alignment only. Inspect cue timing, readability, low motion, and sound by playback.',
}
writeFileSync(join(S.outputDir, 'verification.json'), JSON.stringify(report, null, 2) + '\n')
console.log(checks, {
  fps,
  duration,
  frames: decoded.length,
  repeats: exact.count,
  lowMotion: quietMotion.count,
  lufs,
  peak,
})
if (Object.values(checks).includes(false)) process.exitCode = 1

const pad = (n) => String(n).padStart(2, '0')
async function sheet(mobile) {
  const width = mobile ? 390 : 512
  const height = Math.round((width * video.height) / video.width)
  const margin = 40,
    gap = 20,
    header = 128,
    row = height + 64
  const canvas = createCanvas(margin * 2 + 4 * width + 3 * gap, header + row * 5 + 12)
  const ctx = canvas.getContext('2d')
  const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
  bg.addColorStop(0, '#101a34')
  bg.addColorStop(0.5, '#080e1d')
  bg.addColorStop(1, '#101428')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const mono = 'Menlo, "DejaVu Sans Mono", monospace'
  ctx.font = 'bold 48px "Helvetica Neue", Arial, sans-serif'
  ctx.fillStyle = '#f7faff'
  ctx.fillText('CodeToken', margin, 81)
  ctx.fillStyle = '#abaeff'
  ctx.fillText(' Wrapped', margin + ctx.measureText('CodeToken').width, 81)
  ctx.textAlign = 'right'
  ctx.font = S.zh ? '20px "Hiragino Sans GB", "Heiti TC", sans-serif' : '20px ' + mono
  ctx.fillStyle = '#cbd6ed'
  const title = S.zh
    ? (mobile ? '手机预览   /   宽 390 像素' : '首发视频 01   /   分镜预览')
    : (mobile ? 'MOBILE PREVIEW   /   390 PX' : 'LAUNCH 01   /   CONTACT SHEET')
  ctx.fillText(title, canvas.width - margin, 72)
  ctx.font = '20px ' + mono
  ctx.imageSmoothingQuality = 'high'
  for (const [i, time] of times.entries()) {
    const x = margin + (i % 4) * (width + gap)
    const y = header + Math.floor(i / 4) * row
    const name = pad(i + 1)
    const image = await loadImage(join(S.previewDir, mobile ? 'mobile' : 'desktop', name + '.png'))
    if (mobile && (image.width !== width || image.height !== height))
      throw new Error('Incorrect mobile scale')
    ctx.fillStyle = '#253553'
    ctx.fillRect(x - 1, y - 1, width + 2, height + 2)
    ctx.drawImage(image, x, y, width, height)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#cbd6ed'
    ctx.fillText('00:' + time.toFixed(2).padStart(5, '0'), x, y + height + 32)
    ctx.fillStyle = '#30405d'
    ctx.fillRect(x + 115, y + height + 23, width - 165, 2)
    ctx.fillStyle = time >= 13.5 && time < 23.5 ? '#f7cd85' : '#9faeff'
    ctx.fillRect(x + 115, y + height + 23, ((width - 165) * time) / duration, 2)
    ctx.textAlign = 'right'
    ctx.fillText(name, x + width, y + height + 32)
  }
  writeFileSync(
    base + (mobile ? '-mobile-preview.jpg' : '-contact-sheet.jpg'),
    await canvas.encode('jpeg', 95),
  )
}
await sheet(false)
await sheet(true)
