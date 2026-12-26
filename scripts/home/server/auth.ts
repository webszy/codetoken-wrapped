import { isShareId } from '../../../shared/wrapped/sharing'
import { accountHash } from '../credential'
import { clerkMiddleware } from '@clerk/nuxt/server'

const authenticate = clerkMiddleware({ authorizedParties: ['https://wrapped.codetoken.cloud'] })

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const env = event.context.cloudflare?.env
  // Support the existing production bindings during migration to Nuxt names.
  const publishableKey = env?.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? env?.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  const secretKey = env?.NUXT_CLERK_SECRET_KEY ?? env?.CLERK_SECRET_KEY
  if (typeof publishableKey !== 'string' || !/^pk_live_[\w-]+=*$/.test(publishableKey)
    || typeof secretKey !== 'string' || !/^sk_live_\S+$/.test(secretKey)) {
    throw createError({ statusCode: 503, statusMessage: 'Clerk production keys missing or invalid' })
  }

  // Only the public subtree is serialized by Nuxt. Never mutate shared config.
  const config = useRuntimeConfig(event)
  config.public.clerk.publishableKey = publishableKey
  config.clerk.secretKey = secretKey
  // These two GET routes are always anonymous, including for a signed-in visitor.
  // Do not serialize the visitor's Clerk session into the public SSR payload.
  const path = event.path.split('?')[0]!
  if (['GET', 'HEAD'].includes(event.method) && /^\/api\/reports\/public\/[^/]+\/og\.png$/.test(path)) return
  const share = /^\/(?:report|api\/reports\/public)\/([^/]+)\/?$/.exec(path)
  if (['GET', 'HEAD'].includes(event.method) && isShareId(share?.[1])) {
    setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
    if (path.startsWith('/report/')) {
      const query = getQuery(event)
      if (Object.hasOwn(query, 'task') || Object.hasOwn(query, 'version')) {
        setResponseStatus(event, 404)
        return 'Report unavailable'
      }
    }
    return
  }
  try {
    // Preserve Clerk handshake redirects. Downstream handlers must use
    // event.context.auth({ acceptsToken: 'session_token' }) for identity.
    // Clerk ships a nested copy of h3's identical event declarations.
    const handshake = await authenticate(event as Parameters<typeof authenticate>[0])
    if (handshake) return handshake
    // A signed JWT can outlive its Clerk session. Only allow an authenticated
    // retry of deletion while the durable job is pending.
    if (/^\/(api|admin)(\/|$)/i.test(path)) {
      const auth = event.context.auth?.({ acceptsToken: 'session_token' })
      if (auth?.isAuthenticated && auth.userId) {
        const db: D1Database = env.WRAPPED_DB
        const lock = await db.prepare('SELECT clerk_user_id IS NULL AS done FROM account_deletions WHERE owner_hash=?')
          .bind(await accountHash(auth.userId)).first<{ done: number }>()
        if (lock && (lock.done || path !== '/api/account' || event.method !== 'DELETE')) {
          setResponseStatus(event, 401)
          return { success: false, data: null, code: 'UNAUTHORIZED' }
        }
      }
    }
  }
  catch {
    throw createError({ statusCode: 503, statusMessage: 'Clerk authentication failed' })
  }
})
