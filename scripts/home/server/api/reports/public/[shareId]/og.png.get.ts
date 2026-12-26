import { officialDemo } from '../../../../../../../app/utils/report/official-demo'
import { reportPreview } from '../../../../../../../app/utils/report/preview'
import { isShareId, officialShareId } from '../../../../../../../shared/wrapped/sharing'
import { publicReport } from '../../../../services/sharing'
import { renderPreview } from '../../../../services/render-preview'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
  const failure = (status: number) => {
    setResponseStatus(event, status)
    return 'Image unavailable'
  }
  const id = getRouterParam(event, 'shareId')
  const demo = id === officialShareId
  if (!id || (!demo && !isShareId(id))) return failure(404)
  const query = getQuery(event)
  if (Object.keys(query).some(key => key !== 'v')) return failure(404)
  const env = event.context.cloudflare?.env
  try {
    if (!env?.TASK_READ || !env.WRAPPED_DB) return failure(503)
    const ip = getRequestHeader(event, 'cf-connecting-ip') || 'unknown'
    if (!(await env.TASK_READ.limit({ key: 'og:' + ip })).success) return failure(429)
    const data = demo ? officialDemo : await publicReport(env.WRAPPED_DB, id)
    if (!data) return failure(404)
    const preview = await reportPreview(id, data.report, demo ? officialDemo.nickname : undefined)
    // The query string may only assert the current content hash, never select a version.
    if (query.v !== undefined && query.v !== preview.revision) return failure(404)
    const png = await renderPreview(preview, env.ASSETS, useRuntimeConfig(event).public.siteName, demo)
    // Rendering can span a revocation or account deletion.
    if (!demo) {
      const current = await publicReport(env.WRAPPED_DB, id)
      if (!current || (await reportPreview(id, current.report)).revision !== preview.revision) return failure(404)
    }
    setResponseHeader(event, 'Content-Type', 'image/png')
    return png
  }
  catch {
    return failure(503)
  }
})
