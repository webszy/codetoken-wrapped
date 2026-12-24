import nitro from './.output/server/index.mjs'
import { uploadLetter } from './letters/upload.ts'
import { upload } from './upload.ts'
import { resumeDeletions } from './report-deletion.ts'
import { reconcile } from './reconcile.ts'
import { consume } from './consumer.ts'

// Intercept only the credential-only Agent route before Nitro or Clerk reads it.
export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url)
    const letter = /^\/api\/letter-tasks\/([^/]+)\/submit$/.exec(url.pathname)
    if (letter) return uploadLetter(request, env, letter[1]!)
    const match = /^\/api\/report-tasks\/([^/]+)\/submit$/.exec(url.pathname)
    if (match) return upload(request, env, match[1]!)
    return nitro.fetch(request, env, ctx)
  },
  queue: consume,
  async scheduled(_event, env) {
    const [recovery] = await Promise.all([reconcile(env.WRAPPED_DB), resumeDeletions(env.WRAPPED_DB)])
    console.info('task_reconciliation', recovery)
  },
} satisfies ExportedHandler<WrappedEnv, string>
