// Local-only smoke test against the actual Worker and its final asset binding.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reportYear } from '../../app/constants/prompt.ts'
import { featuredReport, featuredReportUrl } from '../../app/constants/featured-report.ts'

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

if (featuredReport) {
  const page = await request(featuredReportUrl, 200)
  const head = (await page.text()).split('</head>')[0]
  const path = '/api/reports/public/' + featuredReport.slug + '/og.png'
  const matches = [...head.matchAll(/<meta property="og:image" content="([^"]+)"/g)]
  assert.equal(matches.length, 1)
  const url = new URL(matches[0][1])
  assert.equal(url.origin, 'https://wrapped.codetoken.cloud')
  assert.equal(url.pathname, path)
  assert.match(url.search, /^\?v=[a-f0-9]{24}$/)
  assert.ok(head.includes('<meta name="twitter:card" content="summary_large_image">'))
  assert.ok(head.includes('<meta name="twitter:image" content="' + url.href + '">'))
  assert.ok(head.includes('<link rel="canonical" href="' + url.origin + featuredReportUrl + '">'))
  await (await request(path + '?v=invalid', 404)).body?.cancel()
  const image = await request(path + url.search, 200)
  assert.equal(image.headers.get('content-type'), 'image/png')
  assert.equal(image.headers.get('cache-control'), 'private, no-store')
  const bytes = Buffer.from(await image.arrayBuffer())
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200, 630])
}

const id = crypto.randomUUID()
for (const path of ['/report/' + id, '/api/reports/public/' + id, '/api/reports/public/' + id + '/og.png']) {
  const response = await request(path, 404)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  await response.body?.cancel()
}
const rejected = [`/report/${id}?task=private`, `/api/reports/public/${id}?version=1`]
if (featuredReport) rejected.push(featuredReportUrl + '?task=' + id, featuredReportUrl + '?version=')
for (const path of rejected) {
  await (await request(path, 404)).body?.cancel()
}
for (const query of ['', '?task=' + id, '?task=', '?task=invalid', '?version=1', '?task=' + id + '&version=bad']) {
  const response = await request('/report/2026' + query, 200)
  const html = await response.text()
  assert.equal(html.includes('noindex, nofollow'), !!query, query)
  assert.equal(html.includes('CODEX ✦ YEAR IN REVIEW'), !query, query)
  assert.equal(html.includes('AI CODING ✦ YEAR IN REVIEW'), !!query, query)
}
console.log('Verified 2026 Demo, private and invalid task links, unpublished and unknown identifiers')
const pages = [...new Set(['/', '/privacy', '/terms', featuredReportUrl, `/report/${reportYear}`, `/report/${reportYear}?task=${id}`])]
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
const reads = ['/api/reports/overview', `/api/reports/${id}/sharing`, `/api/reports/${id}/versions/1`, `/api/report-tasks/${id}`]
const writes = ['/api/report-tasks', `/api/reports/${id}/sharing`, `/api/report-tasks/${id}/reissue`, `/api/letter-tasks/${id}/reissue`,
  `/api/report-tasks/${id}/submit`, `/api/letter-tasks/${id}/submit`]
const protectedRoutes = [...reads.map(path => [path, 'GET']), ...writes.map(path => [path, 'POST']), ['/api/account', 'DELETE']]
for (const [path, method] of protectedRoutes) {
  const response = await request(path, 401, method)
  assert.equal(response.headers.get('cache-control'), 'private, no-store', path)
  const body = await response.json()
  assert.equal(body.success, false)
  assert.equal(body.data, null)
}
console.log('Verified private, no-store on', pages.length, 'HTML pages and', protectedRoutes.length, 'unauthenticated API responses')
