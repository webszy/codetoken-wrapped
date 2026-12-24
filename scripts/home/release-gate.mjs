import { readiness } from './migrate.mjs'

// Keep the publishing callback unreachable on every failed step. Both local
// verification and production smoke-test the exact packaged Worker and assets.
export async function guardedDeployment({ checkTarget, verifyBuild, read, publish }, log = console.log) {
  checkTarget()
  const artifact = await verifyBuild()
  await readiness(read, log)
  checkTarget()
  await publish(artifact)
}
