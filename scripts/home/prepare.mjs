import assert from 'node:assert/strict'
import { copyFile, lstat, mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { sep } from 'node:path'
import { featuredReportUrl } from '../../app/constants/featured-report.ts'
import { collectorDigest, collectorVersion, skillDigest, skillVersion } from '../../app/constants/collector-integrity.ts'
import { skillPath } from '../../app/constants/prompt.ts'
import { findPromptChunk } from '../skill-assets.mjs'

const source = new URL('./.output/public/', import.meta.url)
const target = new URL('../../dist/home/', import.meta.url)
const report = featuredReportUrl.slice(1)
const config = JSON.parse(await readFile(new URL('../../wrangler.home.jsonc', import.meta.url), 'utf8'))
const origin = 'https://' + config.routes[0].pattern
const home = await readFile(new URL('index.html', source), 'utf8')
const letter = await readFile(new URL(report + '/index.html', source), 'utf8')
const chunk = await findPromptChunk([skillDigest, collectorDigest, skillVersion, collectorVersion, skillPath], source)

assert.ok(home.includes(`href="${featuredReportUrl}"`), 'Missing featured report link')
assert.ok(letter.includes(origin + featuredReportUrl) && letter.includes('/report/envelope.webp'), 'Invalid report page')
assert.ok([origin + skillPath, skillDigest, collectorDigest, chunk].every(value => home.includes(value)), 'Invalid homepage Prompt')
assert.deepEqual(await readFile(new URL('skill.md', source)), await readFile(new URL('../../public/skill.md', import.meta.url)))

// Nuxt also emits error fallbacks and copies the standalone collectors. Only
// publish the two pages, their assets and the verified self-contained Skill.
const files = [
  'index.html', '_payload.json', 'skill.md', 'codetoken-logo.svg',
  `${report}/index.html`, `${report}/_payload.json`,
  'report/envelope.webp', 'report/hand.webp', 'report/font-licenses.txt',
  'report/noto-serif.woff2', 'report/cormorant.woff2', 'report/cormorant-italic.woff2',
]
for (const [directory, pattern] of [
  ['_nuxt', /^[\w./-]+\.(js|css|json)$/],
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

await rm(target, { recursive: true, force: true })
for (const path of files) {
  const destination = new URL(path, target)
  await mkdir(new URL('.', destination), { recursive: true })
  await copyFile(new URL(path, source), destination)
}
console.log(`Prepared ${files.length} files for /, ${featuredReportUrl} and ${skillPath} in dist/home`)
