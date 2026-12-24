import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { collectorDigest, collectorVersion, skillDigest, skillVersion } from '../../app/constants/collector-integrity.ts'
import { createWrappedPrompt } from '../../app/constants/prompt.ts'
import { fixture } from './testing.ts'

const origin = 'https://wrapped.codetoken.cloud'

function instruction(text: string) {
  const command = text.match(/^node --input-type=module -e '(.+)'$/m)?.[1]
  assert.ok(command)
  return command
}

function invoke(home: string, code: string) {
  return spawnSync(process.execPath, ['--permission', '--allow-fs-read=' + home, '--allow-fs-write=' + home,
    '--input-type=module', '-e', code], { cwd: home, env: {}, encoding: 'utf8', timeout: 5000 })
}

test('the copied downloader verifies the full Skill before revealing the guide or creating a file', async (t) => {
  const { home, file } = await fixture(t)
  const skill = await readFile('public/skill.md', 'utf8')
  const prompt = createWrappedPrompt(origin, 'codex')
  assert.equal(createHash('sha256').update(skill).digest('hex'), skillDigest)
  for (const value of [skillDigest, collectorDigest, 'Skill v' + skillVersion, 'Collector v' + collectorVersion]) {
    assert.ok(prompt.includes(value))
    if (value !== skillDigest) assert.ok(skill.includes(value))
  }
  // Replace only the transport. Execute both commands as copied, outside the project.
  const download = async (payload: string, status = 200) => {
    await file('response.md', payload)
    return invoke(home, `
      let calls = 0
      globalThis.fetch = async (url, options) => {
        if (url !== "${origin}/skill.md" || options.credentials !== 'omit' || options.redirect !== 'error'
            || options.body || options.headers || (options.method ?? 'GET') !== 'GET' || ++calls > 1) process.exit(2)
        return new Response(readFileSync('response.md'), { status: ${status} })
      }
      import { readFileSync } from 'node:fs'
      ${instruction(prompt)}
    `)
  }
  for (const [body, status] of [[skill.slice(0, -4), 200], [skill.replace('Run locally', 'Fake guide'), 200],
    ['<html>Not the skill</html>', 200], [skill, 302]] as const) {
    const result = await download(body, status)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /SKILL_INTEGRITY_FAILED/)
    assert.equal(result.stdout, '')
    await assert.rejects(readFile(join(home, 'skill.md')), { code: 'ENOENT' })
  }
  const result = await download(skill)
  assert.equal(result.status, 0, result.stderr)
  assert.ok(!result.stdout.includes('Bundled Zod license'))
  assert.equal(await readFile(join(home, 'skill.md'), 'utf8'), skill)
  assert.equal(invoke(home, instruction(result.stdout)).status, 0)
  assert.deepEqual(await readFile(join(home, 'wrapped.mjs')), await readFile('public/collector/wrapped.mjs'))
})

test('unsupported Node, ambiguous payloads and malformed origins cannot lead to execution', async (t) => {
  const { home, file } = await fixture(t)
  const skill = await readFile('public/skill.md', 'utf8')
  await file('skill.md', skill)
  const runtime = invoke(home, 'Object.defineProperty(process.versions,"node",{value:"22.18.0"});' + instruction(skill))
  assert.equal(runtime.status, 1)
  assert.match(runtime.stderr, /NODE_UNSUPPORTED/)
  await file('skill.md', skill + '\n\x60\x60\x60javascript\nextra()\n\x60\x60\x60\n')
  const duplicate = invoke(home, instruction(skill))
  assert.equal(duplicate.status, 1)
  assert.match(duplicate.stderr, /COLLECTOR_INTEGRITY_FAILED/)
  await assert.rejects(readFile(join(home, 'wrapped.mjs')), { code: 'ENOENT' })
  assert.throws(() => createWrappedPrompt('file:///tmp', 'codex'))
  assert.throws(() => createWrappedPrompt("https://injected'host.invalid", 'codex'))
})

test('the published instructions extract the standalone program byte for byte, even with CRLF', async (t) => {
  const { home, file } = await fixture(t)
  const skill = await readFile('public/skill.md', 'utf8')
  const source = await readFile('public/collector/wrapped.mjs', 'utf8')
  const command = instruction(skill)
  assert.equal(createHash('sha256').update(source).digest('hex'), collectorDigest)
  assert.equal(skill.split(source).length, 2)
  const extract = () => invoke(home, command)
  await file('skill.md', skill.replace(source, 'changed\n'))
  assert.equal(extract().status, 1)
  await file('skill.md', skill.replaceAll('\n', '\r\n'))
  assert.equal(extract().status, 0)
  assert.equal(await readFile(join(home, 'wrapped.mjs'), 'utf8'), source)
  assert.equal(extract().status, 1)
})
