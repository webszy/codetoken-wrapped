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
  try {
    // Preserve Clerk handshake redirects. Downstream handlers must use
    // event.context.auth({ acceptsToken: 'session_token' }) for identity.
    // Clerk ships a nested copy of h3's identical event declarations.
    return await authenticate(event as Parameters<typeof authenticate>[0])
  }
  catch {
    throw createError({ statusCode: 503, statusMessage: 'Clerk authentication failed' })
  }
})
