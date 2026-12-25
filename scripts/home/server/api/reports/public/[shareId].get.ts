import { publicReport } from '../../../services/sharing'
import { isShareId } from '../../../../../../shared/wrapped/sharing'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
  const failure = (status: number) => {
    setResponseStatus(event, status)
    return { success: false, data: null }
  }
  const id = getRouterParam(event, 'shareId')
  if (!isShareId(id) || event.path.includes('?')) return failure(404)
  const env = event.context.cloudflare?.env
  try {
    const ip = getRequestHeader(event, 'cf-connecting-ip') || 'unknown'
    if (!env?.TASK_READ || !env.WRAPPED_DB) return failure(503)
    if (!(await env.TASK_READ.limit({ key: 'public:' + ip })).success) {
      setResponseHeader(event, 'Retry-After', 60)
      return failure(429)
    }
    const data = await publicReport(env.WRAPPED_DB, id)
    return data ? { success: true, data } : failure(404)
  }
  catch {
    return failure(503)
  }
})
