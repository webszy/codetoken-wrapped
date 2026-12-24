import nitro from './.output/server/index.mjs'
import { uploadLetter } from './letters/upload.ts'
import { upload } from './upload.ts'
import { resumeDeletions } from './report-deletion.ts'
import { reconcile } from './reconcile.ts'
import { forNitro } from './owner-request.ts'
import { consume } from './consumer.ts'

// Credential-only Agent uploads keep their independent body limits and authorization.
export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url)
    const letter = /^\/api\/letter-tasks\/([^/]+)\/submit$/.exec(url.pathname)
    if (letter) return uploadLetter(request, env, letter[1]!)
    const match = /^\/api\/report-tasks\/([^/]+)\/submit$/.exec(url.pathname)
    if (match) return upload(request, env, match[1]!)
    return nitro.fetch(forNitro(request), env, ctx)
  },
  queue: consume,
  async scheduled(_event, env) {
    const [recovery, deletions] = await Promise.all([reconcile(env.WRAPPED_DB), resumeDeletions(env.WRAPPED_DB).catch((error) => {
      const reason = error instanceof Error && error.message === 'DELETE_CURSOR_UNAVAILABLE' ? 'cursor' : 'database'
      console.error('report_cleanup_failed', { reason })
      throw new Error('REPORT_CLEANUP_FAILED')
    })])
    console.info('task_reconciliation', recovery)
    console.info('report_cleanup', deletions)
  },
} satisfies ExportedHandler<WrappedEnv, string>
