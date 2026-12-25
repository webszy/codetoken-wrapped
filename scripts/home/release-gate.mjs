import { readiness } from './migrate.mjs'

export function packagedConfig(config, maintenance) {
  return {
    ...config,
    triggers: maintenance ? { crons: [] } : config.triggers,
    main: './code/worker.mjs',
    base_dir: './code',
    assets: { ...config.assets, directory: './assets' },
  }
}

// Keep the publishing callback unreachable on every failed step. Both local
// verification and production smoke-test the exact packaged Worker and assets.
export async function guardedDeployment({ checkTarget, verifyBuild, read, publish, maintenance = false }, log = console.log) {
  checkTarget()
  const artifact = await verifyBuild()
  const blocked = await readiness(read, log, maintenance)
  if (blocked && !maintenance) throw new Error('Maintenance window required')
  checkTarget()
  await publish(artifact)
}
