import siteCodeUrl from '~/assets/letter/wrapped-site.svg?url'
import { encodePng } from './png-stream'
import { createInk } from './ink'
import { cream, engrave, gold } from './stationery'

const width = 1600
const pageHeight = 2000
const gap = 80
const footer = 264

export type PrintPage = (page: number, sheet: HTMLCanvasElement, writing: HTMLCanvasElement, ink: ReturnType<typeof createInk>) => void

export function savePng(blob: Blob, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = filename
  document.body.append(link)
  try {
    link.click()
  }
  finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
}

// Offscreen layers have their own playhead. The snapshot's original pagination
// and painter remain fixed even if the reader changes size while exporting.
function printer(paint: PrintPage) {
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = pageHeight
  const writing = sheet.cloneNode() as HTMLCanvasElement
  const ink = createInk(writing)
  const ctx = sheet.getContext('2d', { willReadFrequently: true })!
  function print(page: number) {
    ctx.save()
    paint(page, sheet, writing, ink)
    ctx.drawImage(writing, 0, 0, 800, 1000)
    ctx.restore()
  }
  function release() {
    sheet.width = writing.width = 0
  }
  return { sheet, ctx, print, release }
}

export async function pagePng(paint: PrintPage, page: number) {
  const output = printer(paint)
  try {
    output.print(page)
    return await new Promise<Blob>((resolve, reject) => {
      output.sheet.toBlob(file => file ? resolve(file) : reject(new Error('Export failed')), 'image/png')
    })
  }
  finally {
    output.release()
  }
}

interface Branding {
  name: string
  website: string
  logo: HTMLImageElement
  // Published reports can supply a real destination encoded in the same style.
  share?: { url: string, qr: HTMLImageElement }
}

// The existing right-hand constellation meets the edges of the gold imprint.
// Use integer output pixels so the 29 × 29 code and its quiet zone stay sharp.
function imprint(ctx: CanvasRenderingContext2D, code: HTMLImageElement, website: string) {
  ctx.save()
  const left = 1230
  const top = 214
  const size = 148
  const { gradient, label, star } = engrave(ctx)
  const rim = gradient(left, top, left + size, top + size, '#b98a47', '#f2d692', '#c29b5b')
  ctx.strokeStyle = rim
  ctx.lineWidth = 1
  ctx.strokeRect(left - 6.5, top - 6.5, size + 13, size + 13)
  for (const x of [left - 6.5, left + size + 6.5]) {
    for (const y of [top - 6.5, top + size + 6.5]) star(x, y, 5, rim)
  }
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(code, left, top, size, size)
  label(website, left + size / 2, top + size + 47, 29, gold, 'ReportSerif', 1.4, 324)
  ctx.restore()
}

function separator(ctx: CanvasRenderingContext2D, brand?: Branding) {
  ctx.save()
  ctx.scale(2, 2)
  const { label, star, flanks, gradient } = engrave(ctx)
  const h = (brand ? footer : gap) / 2
  ctx.fillStyle = gradient(0, 0, 0, h, '#060c17', '#101e33', '#060c17')
  ctx.fillRect(0, 0, 800, h)
  if (brand) {
    const x = 400
    ctx.drawImage(brand.logo, x - 163, 28, 31, 31)
    label(brand.name, x + 20, 52, 22, cream, 'Unbounded', 0, 280)
    flanks(x, 87, 166, 89)
    label(brand.website, x, 94, 22, gold, 'Georgia', 1.25, 305)
  }
  else {
    flanks(400, 20, 22, 190)
    star(400, 20, 8, gold)
  }
  ctx.restore()
}

export interface ExportJob {
  signal: AbortSignal
  onProgress: (percent: number) => void
  brand: Branding
}

export async function annualPng(paint: PrintPage, count: number, { signal, onProgress, brand }: ExportJob) {
  const height = count * pageHeight + (count - 1) * gap + footer
  const code = brand.share?.qr ?? new Image()
  if (!brand.share) code.src = siteCodeUrl
  await Promise.all([
    document.fonts.ready, document.fonts.load('22px Unbounded', brand.name),
    brand.logo.decode(), code.decode(),
  ])
  signal.throwIfAborted()
  const output = printer(paint)
  let completed = 0
  let lastYield = performance.now()

  async function* pixels(rows: number) {
    for (let y = 0; y < rows; y += 64) {
      signal.throwIfAborted()
      const n = Math.min(64, rows - y)
      yield output.ctx.getImageData(0, y, width, n).data
      completed += n
      if (performance.now() - lastYield > 25) {
        onProgress(Math.min(99, Math.floor(completed * 100 / height)))
        await new Promise(resolve => setTimeout(resolve, 0))
        lastYield = performance.now()
      }
    }
  }

  async function* strips() {
    for (let page = 1; page <= count; page++) {
      signal.throwIfAborted()
      output.print(page)
      if (page === 1) imprint(output.ctx, code, brand.website)
      yield* pixels(pageHeight)
      const last = page === count
      separator(output.ctx, last ? brand : undefined)
      yield* pixels(last ? footer : gap)
    }
  }

  try {
    const png = await encodePng(width, height, strips())
    signal.throwIfAborted()
    onProgress(100)
    return png
  }
  finally {
    output.release()
  }
}
