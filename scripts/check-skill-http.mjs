// Run against a local Worker or, explicitly, after publishing the same build.
// Request public pages and assets only. Never execute downloaded code.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { collectorDigest, collectorVersion, skillDigest, skillVersion } from '../app/constants/collector-integrity.ts'
import { schemaDigest, specDigest } from '../app/constants/collection-integrity.ts'
import { featuredReportUrl } from '../app/constants/featured-report.ts'
import { reportYear, skillPath } from '../app/constants/prompt.ts'
import { builtPublic, findPromptChunk } from './skill-assets.mjs'

const home = process.argv.includes('--home')
const configUrl = new URL(home ? '../wrangler.home.jsonc' : '../wrangler.jsonc', import.meta.url)
const release = JSON.parse(await readFile(configUrl, 'utf8'))
const target = process.argv[2]
if (target !== '--production' && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(target ?? '')) {
  throw new Error('Specify http://127.0.0.1:PORT or --production after deployment')
}
const production = home ? 'https://' + release.routes[0].pattern : release.vars.APP_URL
const origin = target === '--production' ? production : target
const root = home ? new URL(release.assets.directory + '/', configUrl) : builtPublic
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

async function get(path, expectedStatus = 200) {
  const response = await fetch(new URL(path, origin), {
    redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30000),
    headers: expectedStatus === 404 ? { accept: 'application/json' } : {},
  })
  if (response.status !== expectedStatus) throw new Error(`HTTP ${response.status} for ${path}, expected ${expectedStatus}`)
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
const homepage = await get('/')
const html = await homepage.text()
if (home) {
  for (const [file, expected] of [['/collector/spec.md', specDigest], ['/collector/report-v1.schema.json', schemaDigest]]) {
    if (sha256(await checkAsset(file)) !== expected || !html.includes(expected)) {
      throw new Error('Mismatched collection contract: ' + file)
    }
  }
  const privateResponse = response => {
    const cache = response.headers.get('cache-control') ?? ''
    if (!/\bprivate\b/i.test(cache) || !/\bno-store\b/i.test(cache)) throw new Error('Missing private cache policy')
  }
  privateResponse(homepage)
  const letterPath = await findPromptChunk(['X-Letter-Confirmed', 'submitLetter', '/api/letter-tasks/', 'Letter task only'], root)
  if (letterPath !== path) await checkAsset(letterPath)
  for (const endpoint of ['/api/report-tasks/' + crypto.randomUUID(), '/api/reports/' + crypto.randomUUID() + '/letters']) {
    const status = await get(endpoint, 401)
    privateResponse(status)
    const guest = await status.json()
    if (guest.success !== false || guest.code !== 'UNAUTHORIZED' || guest.data !== null) {
      throw new Error('Unexpected guest task response')
    }
  }
  // The Skill integrity pins and the interactive task controls can be split
  // across bundles. Verify both against the same production build.
  const controls = await findPromptChunk(['/api/report-tasks', 'submissionToken', 'wrapped:collection:', 'Copy Upload Prompt'], root)
  if (controls !== path && controls !== letterPath) await checkAsset(controls)
  console.log('Verified private cache policy, anonymous report and letter denial and task controls')
  if (!html.includes(`href="${featuredReportUrl}"`)) throw new Error('Missing homepage report link')
  const report = await (await get(featuredReportUrl)).text()
  // A local Worker serves the same public canonical link as the production build.
  if (!report.includes(`rel="canonical" href="${production}${featuredReportUrl}"`) || !report.includes('/report/envelope.webp')) {
    throw new Error('Invalid public demo')
  }
  if (![origin + skillPath, skillDigest, collectorDigest].every(value => html.includes(value))) {
    throw new Error('Invalid homepage Prompt')
  }
  for (const page of [html, report]) {
    if (!page.includes('pk_live_') || /sk_(live|test)_|CLERK_SECRET_KEY|secretKey|ct[wl]1_[a-f0-9]{64}/i.test(page)) {
      throw new Error('Invalid public configuration or exposed credential')
    }
  }
  console.log('Verified featured report', featuredReportUrl)
  await checkAsset('/report/envelope.webp')
  // An unpublished year must reach Nitro, without adding a public probe route.
  const missing = await get(`/report/${reportYear - 1}`, 404)
  if ((await missing.json()).statusCode !== 404) throw new Error('Expected a Nuxt runtime 404')
  for (const path of ['/login', '/api/me', '/dev/design-system', '/collector/wrapped.mjs']) {
    const response = await get(path, 404)
    await response.body?.cancel()
  }
  console.log('Verified Nitro fallback and excluded routes')
}
const references = [...html.matchAll(/<(?:link|script)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)]
if (!references.some(match => match[1] === path || match[1] === origin + path)) {
  throw new Error('Served homepage does not reference the built prompt chunk')
}
await checkAsset(path)
console.log(`Verified Skill v${skillVersion} and collector v${collectorVersion} against the website bundle at ${origin}`)
