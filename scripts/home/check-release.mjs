// Smoke-test a freshly built release with the pinned CLI and throwaway local bindings.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { checkOnline, checkWindow } from './maintenance.mjs'
import { once } from 'node:events'
import { cp, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { guardedDeployment, packagedConfig } from './release-gate.mjs'
import { initLocal, remoteReader, verifyTarget } from './migrate.mjs'
import { promisify } from 'node:util'

const run = promisify(execFile)
const host = '127.0.0.1:8796'
const origin = 'http://' + host
const cli = 'node_modules/wrangler/bin/wrangler.js'
const configPath = 'wrangler.jsonc'
const config = JSON.parse(await readFile(configPath, 'utf8'))
const maintenance = process.argv[2] === '--maintenance'
const deploy = maintenance || process.argv[2] === '--deploy'
const script = maintenance ? 'deploy:maintenance' : 'deploy'
if ((deploy && process.env.npm_lifecycle_event !== script) || process.argv.length !== (deploy ? 3 : 2)) throw new Error('Unexpected arguments')
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, ...localEnv } = process.env
const checkTarget = () => {
  verifyTarget(account, config)
  if (!token) throw new Error('Missing Cloudflare credentials')
  if (maintenance && process.env.WRAPPED_WRITES_FROZEN !== 'confirmed') throw new Error('Maintenance window required')
  if (!maintenance && process.env.WRAPPED_WRITES_FROZEN) throw new Error('Unexpected maintenance flag')
}

const temp = await mkdtemp(join(tmpdir(), 'wrapped-release-'))
const envFile = join(temp, 'local.env')
const packaged = join(temp, 'wrangler.json')
async function command(args, env = localEnv) {
  const child = args
    ? spawn(process.execPath, args, { env, stdio: 'inherit' })
    : spawn('pnpm run verify:home', { shell: true, env, stdio: 'inherit' })
  const [code] = await once(child, 'exit')
  if (code !== 0) throw new Error('Release command failed')
}

async function fingerprint() {
  const hash = bytes => createHash('sha256').update(bytes).digest('hex')
  const directory = join(temp, 'assets')
  const files = (await readdir(directory, { recursive: true, withFileTypes: true })).filter(f => f.isFile())
  const manifest = []
  for (const file of files) {
    const path = join(file.parentPath, file.name)
    manifest.push(hash(await readFile(path)) + '  ' + path.slice(directory.length + 1))
  }
  return JSON.stringify({
    worker: await Promise.all((await readdir(join(temp, 'code'))).sort().map(async name =>
      [name, hash(await readFile(join(temp, 'code', name)))])),
    assets: hash(manifest.sort().join('\n')), config: hash(await readFile(packaged)),
  })
}

async function verifyBuild() {
  // Do not pass the production credentials to Nuxt, tests or local Wrangler.
  await command()
  await command(['scripts/home/prepare.mjs', '--check'])
  await mkdir('.wrangler/types', { recursive: true })
  await command([cli, 'types', '.wrangler/types/wrapped.d.ts', '--config', configPath, '--env-interface', 'WrappedEnv'])
  for (const target of ['worker', 'server']) {
    await command(['node_modules/typescript/bin/tsc', '-p', 'scripts/home/tsconfig.' + target + '.json', '--noEmit'])
  }
  const out = join(temp, 'bundle')
  await command([cli, 'deploy', '--dry-run', '--config', configPath, '--outdir', out])
  if (JSON.stringify(config) !== JSON.stringify(JSON.parse(await readFile(configPath, 'utf8')))) throw new Error('Config changed')
  // No-bundle mode watches the module root. Keep local D1 state, the
  // temporary environment, source maps and public assets outside that root.
  await mkdir(join(temp, 'code'))
  await copyFile(join(out, 'worker.js'), join(temp, 'code/worker.mjs'))
  const modules = (await readdir(out)).filter(name => name.endsWith('.wasm'))
  if (modules.length !== 1) throw new Error('Expected the OG renderer module')
  for (const name of modules) await copyFile(join(out, name), join(temp, 'code', name))
  await cp('dist/home', join(temp, 'assets'), { recursive: true })
  await writeFile(packaged, JSON.stringify(packagedConfig(config, maintenance)))
  await command([cli, 'deploy', '--dry-run', '--no-bundle', '--config', packaged])
  const digest = await fingerprint()
  await smoke()
  if (await fingerprint() !== digest) throw new Error('Artifact changed')
  console.log('Verified SHA-256', digest)
  return digest
}

let worker
async function smoke() {
  await writeFile(envFile, [
    'NUXT_PUBLIC_SITE_URL=' + origin,
    'NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_' + Buffer.from('clerk.example.test$').toString('base64url'),
    'NUXT_CLERK_SECRET_KEY=sk_live_synthetic_local_only',
  ].join('\n'), { mode: 0o600 })
  // A valid but unknown share ID now takes the real public D1 read path.
  const localState = initLocal(temp, localEnv)
  worker = spawn(process.execPath, [
    cli, 'dev', '--no-bundle', '--config', packaged,
    '--local', '--local-upstream', host, '--env-file', envFile, '--ip', '127.0.0.1',
    '--port', '8796', '--inspector-port', '9896', '--persist-to', localState,
  ], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...localEnv, WRANGLER_SEND_METRICS: 'false' } })
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Local Wrangler startup timed out')), 45000)
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(new Error('Local Wrangler exited before startup'))
    })
    worker.stdout.on('data', (data) => {
      if (data.includes('Ready on ' + origin)) {
        clearTimeout(timer)
        resolve()
      }
    })
  })
  for (const args of [['scripts/check-skill-http.mjs', origin], ['scripts/home/check-cache.mjs']]) {
    const { stdout } = await run(process.execPath, args, { env: localEnv })
    process.stdout.write(stdout)
  }
}

try {
  if (deploy) {
    checkTarget()
    const previous = maintenance ? undefined : await checkOnline(process.env.WRAPPED_PREVIOUS_VERSION)
    await guardedDeployment({
      checkTarget, verifyBuild, read: remoteReader(), maintenance,
      async publish(digest) {
        if (maintenance) await checkWindow()
        else await checkOnline(previous)
        if (await fingerprint() !== digest) throw new Error('Artifact changed')
        await command([cli, 'deploy', '--no-bundle', '--config', packaged], process.env)
      },
    })
  }
  else await verifyBuild()
}
catch (error) {
  const reasons = ['MIGRATION_REQUIRED', 'INVALID_HISTORY', 'INVALID_HOME_CONTROL', 'SCHEMA_MISMATCH',
    'TARGET_MISMATCH', 'WRITE_FENCE_REQUIRED', 'Artifact changed', 'INVALID_JOURNAL', 'Maintenance window required', 'Local Wrangler startup timed out',
    'Local Wrangler exited before startup', 'Config changed', 'Release command failed', 'Unexpected maintenance flag',
    'Unexpected traffic', 'Unexpected bindings', 'Unexpected schedule', 'Unexpected queue state', 'Missing queue',
    'Missing Cloudflare credentials', 'Control plane unavailable', 'Invalid control response']
  console.error('WRAPPED_RELEASE_BLOCKED', reasons.includes(error.message) ? error.message : 'Check verification output')
  process.exitCode = 1
}
finally {
  if (worker && worker.exitCode === null && worker.signalCode === null) {
    const exited = once(worker, 'exit')
    worker.kill()
    await exited
  }
  await rm(temp, { recursive: true, force: true })
}
