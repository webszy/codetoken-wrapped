import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import sharp from 'sharp'
import { initWasm } from '@resvg/resvg-wasm'
import { officialDemo } from '../app/utils/report/official-demo.ts'
import { previewFields, reportPreview } from '../app/utils/report/preview.ts'
import { officialShareId } from '../shared/wrapped/sharing.ts'
import { certificateFonts, cjkFont, levelSeals, needsCjk, stationery } from './home/server/services/certificate-assets.ts'
import { certificateTokens, drawPreview, renderCertificate } from './home/server/services/preview-svg.ts'
import { sharingFixture } from './home/sharing-fixture.ts'
import { engage } from './home/server/services/engagement.ts'
import { deleteReport } from './home/report-deletion.ts'

const { report, nickname } = officialDemo
await initWasm(readFileSync(new URL(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm'))))
const fonts = certificateFonts.map(file => readFileSync('scripts/home/server/assets/og/' + file))
const paper = readFileSync('public/' + stationery)

function art(fields: ReturnType<typeof previewFields>) {
  const seal = fields.levelId ? readFileSync('public/' + levelSeals[fields.levelId]!.asset) : undefined
  const fontBuffers = needsCjk(fields.name) ? [...fonts, readFileSync('public/' + cjkFont)] : fonts
  return { paper, seal, fontBuffers, brand: 'CodeToken Wrapped', domain: 'wrapped.codetoken.cloud' }
}

function layout(fields: ReturnType<typeof previewFields>) {
  return drawPreview(fields, art(fields)).replaceAll(/data:image\/png;base64,[^"]+/g, '')
}

test('official metadata and image use public statistics only', async () => {
  const result = await reportPreview(officialShareId, report, nickname)
  assert.equal(result.title, "WalterAIBuilder's 2026 Codex Wrapped | CodeToken")
  assert.equal(result.description, "3.99B observed tokens, 83 active days, 687 sessions. Lv.3 · AI Geek. Discover WalterAIBuilder's 2026 Codex Wrapped.")
  assert.equal(result.url, 'https://wrapped.codetoken.cloud/report/WalterAIBuilder')
  assert.match(result.image, /^https:\/\/wrapped\.codetoken\.cloud\/api\/reports\/public\/WalterAIBuilder\/og\.png\?v=[0-9a-f]{24}$/)
  const svg = layout(result.fields)
  assert.ok(svg.includes('Longest streak') && svg.includes('>15</text>'))
  for (const privateText of [report.identity!.comment, officialDemo.letters[0]!.message, 'Views', 'Likes']) {
    assert.ok(!JSON.stringify(result).includes(privateText) && !svg.includes(privateText))
  }
})

test('no owner profile fallback, no invented zeros, and dynamic agents and years', async () => {
  const id = crypto.randomUUID()
  const data = { ...report, year: 2027, totalTokens: null, sessions: null, activeDays: 1 }
  const result = await reportPreview(id, { ...data, companions: ['claude'] }, 'private@example.org')
  assert.equal(result.title, "A Coder's 2027 Claude Wrapped | CodeToken")
  assert.equal(result.description, "1 active day. Discover A Coder's 2027 Claude Wrapped.")
  assert.equal(result.fields.tokens, undefined)
  assert.equal(result.fields.level, undefined)
  assert.ok(!result.image.includes('private'))
  const svg = layout(result.fields)
  assert.match(svg, />Anonymous<\/text>/)
  assert.match(svg, /2027 · CLAUDE WRAPPED/)
  assert.doesNotMatch(svg, /private|NaN|undefined|null|Lv\./)
  assert.equal(svg.match(/<image /g)?.length, 1)
  assert.equal(previewFields({ ...data, totalTokens: 0 }).tokens, '0')
  assert.equal(previewFields(report, '<script>alert(1)</script>').name, undefined)
  assert.equal(previewFields(report, 'file:///Users/secret').name, undefined)
})

test('an unchanged public projection retains its revision until a successful replacement', async (t) => {
  const f = await sharingFixture(t)
  const current = async () => {
    const data = await f.guest()
    return data ? reportPreview(f.shareId, data.report) : null
  }
  await f.save(f.task, 21)
  assert.equal(await current(), null)
  await f.share(true)
  const first = (await current())!
  assert.equal(first.fields.tokens, '4.93M')
  const guest = { anonymous: crypto.randomUUID() }
  await engage(f.db, f.shareId, guest, 'view')
  await engage(f.db, f.shareId, guest, { liked: true })
  const failed = await f.create()
  await f.save(failed, 28, false)
  assert.deepEqual(await current(), first)
  f.sql.prepare("UPDATE report_tasks SET status='failed' WHERE id=?").run(failed.taskId)
  assert.deepEqual(await current(), first)
  await f.save(await f.create(), 33)
  const next = (await current())!
  assert.equal(next.url, first.url)
  assert.notEqual(next.image, first.image)
  assert.notEqual(next.description, first.description)
  await f.share(false)
  assert.equal(await current(), null)
  await f.share(true)
  assert.deepEqual(await current(), next)
  await deleteReport(f.db, f.owner, f.reportId)
  assert.equal(await current(), null)
})

test('compact units carry, trim and keep the raw level on both sides of each threshold', () => {
  const samples = [
    [0, '0'], [999, '999'], [12500, '12.5K'], [999995, '1M'], [1250000, '1.25M'],
    [100000000, '100M'], [999990000, '999.99M'], [999995000, '1B'], [1000000000, '1B'],
    [3990000000, '3.99B'], [12680000000, '12.68B'], [128560000000, '128.56B'],
    [999990000000, '999.99B'], [999999999999, '1T'], [1250000000000, '1.25T'],
    [12680000000000, '12.68T'], [Number.MAX_SAFE_INTEGER, '9007.2T'],
  ] as const
  for (const [totalTokens, expected] of samples) {
    assert.equal(certificateTokens(previewFields({ ...report, totalTokens }).tokens), expected)
  }
  for (const [index, threshold] of [0, 1e8, 1e9, 5e9, 2e10, 1e11].entries()) {
    const fields = (delta: number) => previewFields({ ...report, totalTokens: threshold + delta })
    assert.equal(fields(-1).levelId, index || undefined)
    assert.equal(fields(0).levelId, index + 1)
    assert.equal(fields(1).levelId, index + 1)
    if (index) assert.equal(certificateTokens(fields(-1).tokens), certificateTokens(fields(0).tokens))
  }
  for (const totalTokens of [NaN, Infinity, -1, null]) {
    const fields = previewFields({ ...report, totalTokens })
    assert.equal(fields.level, undefined)
    assert.equal(certificateTokens(fields.tokens), '—')
  }
})

test('names are measured with local fonts and only approved fields reach the certificate', async () => {
  const anonymous = await reportPreview(crypto.randomUUID(), report, 'PrivateOwner')
  assert.doesNotMatch(layout(anonymous.fields), /PrivateOwner/)
  assert.match(layout(previewFields(report, '@@W')), />@W<\/text>/)
  assert.match(layout(previewFields(report, '@独立开发者')), />@独立开发者<\/text>/)
  assert.match(layout(previewFields(report, 'W'.repeat(100))), />@W+…<\/text>/)
  assert.match(layout(previewFields(report, 'Étoile_Данные')), />@Étoile_Данные<\/text>/)
  const zero = previewFields({ ...report, totalTokens: 0, activeDays: 0, longestStreak: 0, sessions: 0 })
  assert.equal(layout(zero).match(/>0<\/text>/g)?.length, 4)
  assert.notEqual(anonymous.revision, (await reportPreview(crypto.randomUUID(), report)).revision)
})

test('all six seals are distinct and produce decodable sRGB certificates', async () => {
  const seals = new Set<string>()
  for (const [index, totalTokens] of [12500, 1e8, 3.99e9, 1.268e10, 4.25e10, 9.9999e11].entries()) {
    const fields = previewFields({ ...report, totalTokens, sessions: 12345678 }, index === 1 ? '独立开发者' : nickname)
    assert.equal(fields.levelId, index + 1)
    const resources = art(fields)
    const seal = resources.seal!
    assert.equal((await sharp(seal).metadata()).hasAlpha, true)
    seals.add(Buffer.from(await crypto.subtle.digest('SHA-256', seal)).toString('hex'))
    const png = renderCertificate(fields, resources)
    const { info } = await sharp(png).raw().toBuffer({ resolveWithObject: true })
    assert.deepEqual([info.width, info.height], [1200, 630])
    assert.equal(Buffer.from(png).subarray(37, 41).toString(), 'sRGB')
  }
  assert.equal(seals.size, 6)
})
