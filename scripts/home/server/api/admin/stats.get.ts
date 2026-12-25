import { ranges, type StatsRange } from '../../../../../shared/wrapped/distribution.ts'
import { readStats } from '../../services/stats.ts'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const fail = (status: number) => {
    setResponseStatus(event, status)
    return { success: false, data: null }
  }
  if (event.context.wrappedOperator !== true) return fail(403)
  const query = getQuery(event)
  const range = query.range ?? '7d'
  const after = query.after ?? '0'
  if (Object.keys(query).some(key => !['range', 'after'].includes(key))
    || !ranges.includes(range as StatsRange) || typeof after !== 'string' || !/^\d{1,15}$/.test(after)) return fail(400)
  try {
    const env = event.context.cloudflare?.env
    if (!env?.WRAPPED_DB || !env.TASK_READ) return fail(503)
    if (!(await env.TASK_READ.limit({ key: 'operator:stats' })).success) return fail(429)
    const data = await readStats(env.WRAPPED_DB, range as StatsRange, Number(after))
    return { success: true, data }
  }
  catch { return fail(503) }
})
