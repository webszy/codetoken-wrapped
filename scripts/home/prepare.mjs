import assert from 'node:assert/strict'
import { copyFile, lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { sep } from 'node:path'
import { creatorProjects } from '../../app/constants/creator-projects.ts'
import { schemaDigest, specDigest } from '../../app/constants/collection-integrity.ts'
import { featuredReportUrl } from '../../app/constants/featured-report.ts'
import { collectorDigest, collectorVersion, skillDigest, skillVersion } from '../../app/constants/collector-integrity.ts'
import { skillPath } from '../../app/constants/prompt.ts'
import { cjkFont, levelSeals, stationery } from './server/services/certificate-assets.ts'
import { findPromptChunk } from '../skill-assets.mjs'

const source = new URL('./.output/public/', import.meta.url)
const target = new URL('../../dist/home/', import.meta.url)
const configUrl = new URL('../../wrangler.home.jsonc', import.meta.url)
const config = JSON.parse(await readFile(configUrl, 'utf8'))
const build = JSON.parse(await readFile(new URL('./.output/nitro.json', import.meta.url), 'utf8'))
assert.equal(build.preset, 'cloudflare-module', 'Expected a Nitro Workers build')
assert.equal(new URL(config.main, configUrl).href, new URL('./worker.ts', import.meta.url).href)
assert.ok((await lstat(new URL('./.output/server/index.mjs', import.meta.url))).isFile())
assert.deepEqual(config.queues.consumers, [{
  queue: config.queues.producers[0].queue, max_batch_size: 10, max_concurrency: 2,
  max_batch_timeout: 5, max_retries: 3, retry_delay: 30, dead_letter_queue: 'codetoken-wrapped-dead',
}, {
  queue: 'codetoken-wrapped-dead', max_batch_size: 5, max_concurrency: 1,
  max_batch_timeout: 5, max_retries: 100, retry_delay: 1800,
}])
assert.deepEqual(config.triggers.crons, ['*/10 * * * *'])
assert.ok((await lstat(new URL(config.main, configUrl))).isFile(), 'Missing Worker entry')
assert.equal(new URL(config.assets.directory + '/', configUrl).href, target.href, 'Publish only the filtered assets')
assert.equal(config.assets.binding, 'ASSETS')

assert.equal(config.name, 'codetoken-wrapped')
assert.equal(config.keep_vars, true, 'Preserve dashboard bindings')
assert.equal(config.routes[0].pattern, 'wrapped.codetoken.cloud')
const collectionFiles = ['skill.md', 'collector/spec.md', 'collector/report-v1.schema.json']

// Asset-first routing must never skip Clerk or serve cached session state.
const files = [
  ...collectionFiles, 'codetoken-logo.svg', 'wrapped-og.png', 'robots.txt', 'sitemap.xml',
  'login/envelope.webp', 'login/mont-regular.woff', 'login/mont-bold.woff', 'login/google.svg', 'login/github.svg',
  'report/envelope.webp', 'report/hand.webp', 'report/walter-ai-builder.jpg', 'report/font-licenses.txt',
  stationery, ...Object.values(levelSeals).map(seal => seal.asset),
  cjkFont, 'report/noto-serif.woff2', 'report/cormorant.woff2', 'report/cormorant-italic.woff2',
]
// Only the active creator logos and the actual font subsets are public.
for (const project of creatorProjects.filter(item => item.enabled && item.logo !== '/codetoken-logo.svg')) {
  assert.match(project.logo, /^\/creator-projects\/[\w-]+\.(webp|svg)$/)
  files.push(project.logo.slice(1))
}
for (const subset of ['cyrillic-ext', 'cyrillic', 'latin-ext', 'latin', 'vietnamese']) {
  files.push('aster/unbounded-' + subset + '.woff2')
}
const publicRoot = new URL('../../public/', import.meta.url)
for (const path of files) {
  const original = await readFile(new URL(path, publicRoot))
  assert.ok(original.equals(await readFile(new URL(path, source))), 'Changed public file: ' + path)
}

// The Nuxt build owns this namespace. Never classify a hand-authored public file by its name.
assert.ok(!(await readdir(publicRoot)).includes('_nuxt'), 'Reserved public/_nuxt directory')
const latest = '_nuxt/builds/latest.json'
const { id } = JSON.parse(await readFile(new URL(latest, source), 'utf8'))
assert.match(id, /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/)
const meta = '_nuxt/builds/meta/' + id + '.json'
assert.equal(JSON.parse(await readFile(new URL(meta, source), 'utf8')).id, id)
const hashed = [meta]
for (const name of await readdir(new URL('_nuxt/', source), { recursive: true })) {
  const path = '_nuxt/' + name.replaceAll(sep, '/')
  if (path === latest || path === meta || path === '_nuxt/builds' || path === '_nuxt/builds/meta') continue
  assert.match(path, /^_nuxt\/(?:[\w-]{8}\.js|[\w-]+\.[\w-]{8}\.css|caveat\.[\w-]{8}\.ttf|observatory\.[\w-]{8}\.webp)$/)
  hashed.push(path)
}
assert.ok(hashed.some(path => path.endsWith('.js')) && hashed.some(path => path.endsWith('.css')))
files.push(latest, ...hashed.sort())

let signInIncluded = false
let accountIncluded = false
let userButtonIncluded = false
for (const path of files) {
  assert.ok((await lstat(new URL(path, source))).isFile(), 'Expected a regular file: ' + path)
  const contents = await readFile(new URL(path, source))
  if (/sk_(live|test)_|CLERK_SECRET_KEY|ct[wl]1_[a-f0-9]{64}|PRIVATE-SYNTHETIC-MARKER|\/dev\/design-system|-----BEGIN [\w ]*PRIVATE KEY-----/.test(contents.toString('latin1'))) {
    throw new Error('Unexpected private or development content in ' + path)
  }
  if (path.endsWith('.js') && contents.includes('mountSignIn')) signInIncluded = true
  if (path.endsWith('.js') && contents.includes('My 2026 Wrapped')) accountIncluded = true
  if (path.endsWith('.js') && contents.includes('mountUserButton')) userButtonIncluded = true
}
assert.ok(signInIncluded && accountIncluded && userButtonIncluded, 'Production build missing Clerk account controls')

// Emit disjoint rules. A broad /_nuxt/* immutable rule would also match
// builds/latest.json, whose URL is stable across releases.
assert.ok(hashed.length < 100, 'Review static header rules before exceeding the asset rule budget')
const headers = hashed.map(path => '/' + path + '\n  Cache-Control: public, max-age=31536000, immutable\n').join('')
  + '/' + latest + '\n  Cache-Control: no-cache\n'

if (!process.argv.includes('--check')) {
  await rm(target, { recursive: true, force: true })
  for (const path of files) {
    const destination = new URL(path, target)
    await mkdir(new URL('.', destination), { recursive: true })
    await copyFile(new URL(path, source), destination)
  }
  await writeFile(new URL('_headers', target), headers)
}

// Check the exact directory Wrangler reads, including when rechecking an existing artifact.
const actual = []
for (const name of await readdir(target, { recursive: true })) {
  const path = name.replaceAll(sep, '/')
  const entry = await lstat(new URL(path, target))
  if (entry.isDirectory()) continue
  assert.ok(entry.isFile(), 'Unexpected link or special file: ' + path)
  actual.push(path)
}
assert.deepEqual(actual.sort(), [...files, '_headers'].sort(), 'Unexpected release inventory')
assert.ok(await readFile(new URL('_headers', target), 'utf8') === headers, 'Incorrect static header rules')
for (const path of files) {
  const bytes = await readFile(new URL(path, target))
  assert.ok(bytes.equals(await readFile(new URL(path, source))), 'Release bytes differ: ' + path)
}
await findPromptChunk([skillDigest, collectorDigest, skillVersion, collectorVersion, skillPath, schemaDigest, specDigest,
  'Collect Only', 'Full Workflow', 'Upload Only'], target)
await findPromptChunk(['X-Letter-Confirmed', 'submitLetter', '/api/letter-tasks/', 'Letter task only'], target)
console.log(`Verified ${config.main} and ${files.length} public files in dist/home for /, ${featuredReportUrl} and ${skillPath}`)
