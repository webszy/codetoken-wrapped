import nitro from './.output/server/index.mjs'
import { uploadLetter } from './letters/upload.ts'
import { upload } from './upload.ts'
import { queued, scheduled } from './background.ts'
import { forNitro } from './owner-request.ts'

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
  queue: queued,
  scheduled,
} satisfies ExportedHandler<WrappedEnv, string>
