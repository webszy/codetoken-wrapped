import assert from 'node:assert/strict'
import { copyFile, lstat, mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { sep } from 'node:path'
import { featuredReportUrl } from '../../app/constants/featured-report.ts'
import { collectorDigest, collectorVersion, skillDigest, skillVersion } from '../../app/constants/collector-integrity.ts'
import { skillPath } from '../../app/constants/prompt.ts'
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
await findPromptChunk([skillDigest, collectorDigest, skillVersion, collectorVersion, skillPath], source)
await findPromptChunk(['X-Letter-Confirmed', 'submitLetter', '/api/letter-tasks/', 'Letter task only'], source)
const collectionFiles = ['skill.md', 'collector/spec.md', 'collector/report-v1.schema.json']
for (const name of collectionFiles) {
  assert.deepEqual(await readFile(new URL(name, source)), await readFile(new URL('../../public/' + name, import.meta.url)))
}

// Asset-first routing must never skip Clerk or serve cached session state.
const files = [
  ...collectionFiles, 'codetoken-logo.svg', 'wrapped-og.png', 'robots.txt', 'sitemap.xml',
  'login/envelope.webp', 'login/mont-regular.woff', 'login/mont-bold.woff', 'login/google.svg', 'login/github.svg',
  'report/envelope.webp', 'report/hand.webp', 'report/font-licenses.txt',
  'report/noto-serif.woff2', 'report/cormorant.woff2', 'report/cormorant-italic.woff2',
]
for (const [directory, pattern] of [
  ['_nuxt', /^(?:[\w./-]+\.(?:js|css|json)|caveat\.[\w-]+\.ttf|observatory\.[\w-]+\.webp)$/],
  ['aster', /^[\w-]+\.woff2$/],
  ['creator-projects', /^[\w-]+\.(webp|svg)$/],
]) {
  for (const name of await readdir(new URL(directory + '/', source), { recursive: true })) {
    const path = name.replaceAll(sep, '/')
    const entry = await lstat(new URL(directory + '/' + path, source))
    if (entry.isDirectory()) continue
    assert.ok(entry.isFile() && pattern.test(path) && !/\.(env|vars)/i.test(path), 'Unexpected asset: ' + path)
    files.push(directory + '/' + path)
  }
}

let signInIncluded = false
let accountIncluded = false
let userButtonIncluded = false
for (const path of files) {
  const contents = await readFile(new URL(path, source))
  if (/sk_(live|test)_|CLERK_SECRET_KEY|ct[wl]1_[a-f0-9]{64}/.test(contents.toString('latin1'))) {
    throw new Error('Possible private credential in ' + path)
  }
  if (path.endsWith('.js') && contents.includes('mountSignIn')) signInIncluded = true
  if (path.endsWith('.js') && contents.includes('My Link')) accountIncluded = true
  if (path.endsWith('.js') && contents.includes('mountUserButton')) userButtonIncluded = true
}
assert.ok(signInIncluded && accountIncluded && userButtonIncluded, 'Production build missing Clerk account controls')

await rm(target, { recursive: true, force: true })
for (const path of files) {
  const destination = new URL(path, target)
  await mkdir(new URL('.', destination), { recursive: true })
  await copyFile(new URL(path, source), destination)
}
console.log(`Prepared ${config.main} and ${files.length} public files in dist/home for /, ${featuredReportUrl} and ${skillPath}`)
