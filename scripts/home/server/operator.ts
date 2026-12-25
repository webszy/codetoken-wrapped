import { operatorStatus } from './services/operator.ts'

export default defineEventHandler((event) => {
  const path = event.path.split('?')[0]!
  if (!/^\/(api\/)?admin(\/|$)/i.test(path)) return
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
  setResponseHeader(event, 'X-Robots-Tag', 'noindex, nofollow')
  const session = event.context.auth?.({ acceptsToken: 'session_token' })
  const status = operatorStatus(session, event.context.cloudflare?.env?.ADMIN_USER_IDS)
  if (status !== 200) {
    setResponseStatus(event, status)
    return { success: false, data: null }
  }
  // Request-local authorization only. Both consumers reject a missing check.
  event.context.wrappedOperator = true
})
