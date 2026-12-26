import { initWasm } from '@resvg/resvg-wasm'
import wasm from '@resvg/resvg-wasm/index_bg.wasm?module'
import type { reportPreview } from '../../../../app/utils/report/preview'
import { certificateFonts, cjkFont, levelSeals, needsCjk, stationery } from './certificate-assets'
import { renderCertificate } from './preview-svg'

let initialized: Promise<void> | undefined
// Worker isolates cannot invalidate one another's memory. Only keep the
// standalone demo across requests, never a user's rendered certificate.
let demoImage: { key: string, bytes: Uint8Array } | undefined
const files = new Map<string, Uint8Array>()

// Only the finite local asset manifest can reach this cache. Do not share
// pending I/O between requests or retain an unsuccessful response.
async function asset(path: string, assets: Fetcher, url: string) {
  const cached = files.get(path)
  if (cached) return cached
  const response = await assets.fetch(new URL('/' + path, url))
  if (!response.ok) throw new Error('Missing certificate asset')
  const data = new Uint8Array(await response.arrayBuffer())
  files.set(path, data)
  return data
}

async function loadFont(file: string) {
  const cached = files.get(file)
  if (cached) return cached
  const data = await useStorage('assets:server').getItemRaw<Uint8Array>('og/' + file)
  if (!data) throw new Error('Missing preview font')
  files.set(file, data)
  return data
}

// Called only after public access and the current revision have been checked.
export async function renderPreview({ fields, revision, url }: Awaited<ReturnType<typeof reportPreview>>, assets: Fetcher, brand: string, demo = false) {
  const key = revision + ':' + brand
  if (demo && demoImage?.key === key) return demoImage.bytes
  await (initialized ??= initWasm(wasm))
  const current = fields.levelId ? levelSeals[fields.levelId] : undefined
  const [paper, seal, fontBuffers] = await Promise.all([
    asset(stationery, assets, url),
    current ? asset(current.asset, assets, url) : undefined,
    Promise.all(certificateFonts.map(loadFont)),
  ])
  if (needsCjk(fields.name)) {
    fontBuffers.push(await asset(cjkFont, assets, url))
  }
  const bytes = renderCertificate(fields, { paper, seal, fontBuffers, brand, domain: new URL(url).hostname })
  if (demo) demoImage = { key, bytes }
  return bytes
}
