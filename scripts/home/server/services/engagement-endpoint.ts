import { z } from 'zod'
import { isShareId, officialShareId } from '../../../../shared/wrapped/sharing.ts'
import { ownerRequest } from '../../owner-request.ts'
import { readJson } from '../../request.ts'
import { engage, type Visitor } from './engagement.ts'

const cookie = '__Host-wrapped-visitor'
const likeBody = z.strictObject({ liked: z.boolean() })
const viewBody = z.strictObject({})

export function automatedVisit(agent: string, purpose: string) {
  return /prefetch|prerender|preview/i.test(purpose)
    || /bot|spider|crawl|slurp|facebookexternalhit|facebookcatalog|meta-external|whatsapp|preview|unfurl|embedly|googleother|google-inspectiontool|lighthouse|curl\/|wget\//i.test(agent)
}

export function engagementEndpoint(action: 'read' | 'view' | 'like') {
  return defineEventHandler(async (event) => {
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
    setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
    const failure = (status: number) => {
      setResponseStatus(event, status)
      return { success: false, data: null }
    }
    const id = getRouterParam(event, 'shareId')
    if (!id || (!isShareId(id) && id !== officialShareId) || event.path.includes('?')) return failure(404)
    const header = (name: string) => getRequestHeader(event, name) ?? ''
    const write = action !== 'read'
    try {
      if (write) {
        if (header('origin') !== 'https://wrapped.codetoken.cloud') return failure(403)
        if (header('content-type').split(';')[0]?.trim().toLowerCase() !== 'application/json') return failure(415)
      }
      const env = event.context.cloudflare?.env
      const limiter = write ? env?.TASK_MUTATE : env?.TASK_READ
      if (!env?.WRAPPED_DB || !limiter) return failure(503)
      const ip = header('cf-connecting-ip') || 'unknown'
      if (!(await limiter.limit({ key: 'engagement:' + action + ':' + ip })).success) {
        setResponseHeader(event, 'Retry-After', 60)
        return failure(429)
      }

      const session = event.context.auth?.({ acceptsToken: 'session_token' })
      if (!session || (session.isAuthenticated && !session.userId)) return failure(503)
      const account = session.isAuthenticated ? session.userId : null
      const stored = getCookie(event, cookie)
      const anonymous = isShareId(stored) ? stored : undefined
      const visitor: Visitor = account ? { userId: account } : { anonymous: anonymous ?? crypto.randomUUID() }
      const automated = automatedVisit(header('user-agent'), header('purpose') + ' ' + header('sec-purpose'))
      let operation: Parameters<typeof engage>[3] = 'read'
      if (write) {
        const request = ownerRequest(event.context.cloudflare?.request)
        if (!request) return failure(400)
        const body = await readJson(request, 128, 'REQUEST_TOO_LARGE')
        if (body instanceof Response) return failure(body.status)
        if (session.sessionClaims?.exp && session.sessionClaims.exp <= Date.now() / 1000) return failure(401)
        if (action === 'like') {
          const parsed = likeBody.safeParse(body.input)
          if (!parsed.success) return failure(400)
          operation = parsed.data
        }
        else {
          if (!viewBody.safeParse(body.input).success) return failure(400)
          if (!automated) operation = 'view'
        }
      }
      // A cookieless client must establish a stable first-party session before
      // it can write. Repeated anonymous POSTs without cookies cannot add votes.
      const missing = !account && !anonymous
      const result = await engage(env.WRAPPED_DB, id, visitor, missing ? 'read' : operation, Date.now(), header('x-wrapped-channel'))
      if (!result) return failure(404)
      if (missing && write) return failure(428)
      if (result.recorded) setResponseHeader(event, 'X-Wrapped-Visit', '1')
      if (!write && !automated) {
        if (missing && 'anonymous' in visitor) {
          setCookie(event, cookie, visitor.anonymous, {
            secure: true, httpOnly: true, sameSite: 'lax', path: '/', maxAge: 365 * 86400,
          })
        }
        if (result.needsView) setResponseHeader(event, 'X-Wrapped-Record-View', '1')
      }
      return { success: true, data: result.data }
    }
    catch {
      return failure(503)
    }
  })
}
