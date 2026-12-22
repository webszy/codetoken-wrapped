// Run against a local Worker or, explicitly, after publishing the same build.
// Only request the homepage and public assets. Never execute downloaded code.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { collectorDigest, collectorVersion, skillDigest, skillVersion } from '../app/constants/collector-integrity.ts'
import { skillPath } from '../app/constants/prompt.ts'
import { builtPublic, findPromptChunk } from './skill-assets.mjs'

const release = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
const target = process.argv[2]
if (target !== '--production' && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(target ?? '')) {
  throw new Error('Specify http://127.0.0.1:PORT or --production after deployment')
}
const origin = target === '--production' ? release.vars.APP_URL : target
const root = process.argv.includes('--home') ? new URL('../dist/home/', import.meta.url) : builtPublic
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

async function get(path) {
  const response = await fetch(new URL(path, origin), {
    redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30000),
  })
  if (response.status !== 200) throw new Error(`HTTP ${response.status} for ${path}`)
  return response
}

async function checkAsset(path) {
  const expected = await readFile(new URL('.' + path, root))
  const response = await get(path)
  const type = response.headers.get('content-type') ?? ''
  if (/text\/html/i.test(type)) throw new Error('Unexpected HTML for ' + path)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.equals(expected)) throw new Error('Served bytes differ from the build for ' + path)
  console.log(path, response.status, type, bytes.length, sha256(bytes))
  return bytes
}

const skill = await checkAsset(skillPath)
const programs = [...skill.toString().matchAll(/^\x60{3}javascript\n([\s\S]*?\n)\x60{3}$/gm)]
if (sha256(skill) !== skillDigest || programs.length !== 1 || sha256(programs[0][1]) !== collectorDigest) {
  throw new Error('Skill or embedded collector integrity failure')
}
const path = await findPromptChunk([skillDigest, collectorDigest, skillVersion, collectorVersion, skillPath], root)
const html = await (await get('/')).text()
const references = [...html.matchAll(/<(?:link|script)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)]
if (!references.some(match => match[1] === path || match[1] === origin + path)) {
  throw new Error('Served homepage does not reference the built prompt chunk')
}
await checkAsset(path)
console.log(`Verified Skill v${skillVersion} and collector v${collectorVersion} against the website bundle at ${origin}`)
