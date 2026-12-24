// Local-only smoke test against the actual Worker and its final asset binding.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reportYear } from '../../app/constants/prompt.ts'
import { featuredReportUrl } from '../../app/constants/featured-report.ts'

const origin = 'http://127.0.0.1:8796'
const directory = new URL('../../dist/home/', import.meta.url)
const headers = await readFile(new URL('_headers', directory), 'utf8')
const paths = headers.split('\n').filter(line => line.startsWith('/'))
const assets = []
for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
  if (entry.isFile() && entry.name !== '_headers') {
    assets.push('/' + relative(fileURLToPath(directory), entry.parentPath + sep + entry.name).replaceAll(sep, '/'))
  }
}
assert.deepEqual(paths.sort(), assets.filter(path => path.startsWith('/_nuxt/')).sort())
assert.ok(paths.some(path => path.endsWith('.js')) && paths.some(path => path.endsWith('.css')))

async function request(path, status, method = 'GET') {
  const result = await fetch(origin + path, {
    method, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(10000),
    ...(method === 'POST' && { headers: { 'Content-Type': 'application/json' }, body: '{}' }),
  })
  assert.equal(result.status, status, path)
  return result
}

for (const path of assets) {
  const result = await request(path, 200)
  const cache = result.headers.get('cache-control')
  if (path === '/_nuxt/builds/latest.json') assert.equal(cache, 'no-cache', path)
  else if (path.startsWith('/_nuxt/')) assert.equal(cache, 'public, max-age=31536000, immutable', path)
  else assert.equal(cache, 'public, max-age=0, must-revalidate', path)
  assert.ok(Buffer.from(await result.arrayBuffer()).equals(await readFile(new URL('.' + path, directory))), path)
}
console.log('Verified headers and bytes for', paths.length - 1, 'versioned assets, latest.json and', assets.length - paths.length, 'stable assets')

const id = crypto.randomUUID()
const pages = ['/', '/privacy', '/terms', featuredReportUrl, `/report/${reportYear}?task=${id}`]
for (const path of pages) {
  const response = await request(path, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store', path)
  assert.match(response.headers.get('content-type') ?? '', /text\/html/, path)
  if (path === '/privacy') {
    const html = await response.text()
    assert.match(html, /My Wrapped .*select the report.*Delete.*Delete Report/)
    assert.match(html, /versions and saved AI letters from active application storage in batches/)
    assert.match(html, /delete all your reports.*individually/)
    assert.match(html, /request deletion of your account/)
    assert.match(html, /cannot delete images.*downloaded to your device/)
    assert.match(html, /backups.*retention/)
    assert.match(html, /mailto:cycceme@gmail\.com/)
  }
  else await response.body?.cancel()
}

// No cookies or live task IDs. Even credential errors must never be cached.
const reads = ['/api/reports/overview', `/api/reports/${id}/versions/1`, `/api/report-tasks/${id}`]
const writes = ['/api/report-tasks', `/api/report-tasks/${id}/reissue`, `/api/letter-tasks/${id}/reissue`,
  `/api/report-tasks/${id}/submit`, `/api/letter-tasks/${id}/submit`]
for (const path of [...reads, ...writes]) {
  const response = await request(path, 401, reads.includes(path) ? 'GET' : 'POST')
  assert.equal(response.headers.get('cache-control'), 'private, no-store', path)
  const body = await response.json()
  assert.equal(body.success, false)
  assert.equal(body.data, null)
}
console.log('Verified private, no-store on', pages.length, 'HTML pages and', reads.length + writes.length, 'unauthenticated API responses')
