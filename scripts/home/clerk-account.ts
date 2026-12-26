import { z } from 'zod'

// The Cron consumer runs outside Nitro. Both entry points use the same Clerk
// Backend API, the same Worker-only secret binding and fixed destinations.
export type ClerkBindings = { NUXT_CLERK_SECRET_KEY?: string, CLERK_SECRET_KEY?: string }

const missing = z.object({ errors: z.tuple([z.object({ code: z.literal('resource_not_found') })]) })
const session = z.object({ id: z.string(), user_id: z.string(), status: z.string(), actor: z.unknown().nullish() })
const list = z.object({ data: z.array(session), total_count: z.int().nonnegative() })

export function clerkAccount(env: ClerkBindings) {
  const secret = env.NUXT_CLERK_SECRET_KEY ?? env.CLERK_SECRET_KEY
  async function request(path: string, method = 'GET'): Promise<unknown> {
    if (!secret || !/^sk_live_\S+$/.test(secret)) throw new Error('CLERK_UNAVAILABLE')
    const response = await fetch('https://api.clerk.com/v1/' + path, {
      method, redirect: 'manual', signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    })
    const body: unknown = await response.json()
    if (response.status === 404 && missing.safeParse(body).success) return null
    if (response.status !== 200 || !body) throw new Error('CLERK_UNAVAILABLE')
    return body
  }

  async function active(owner: string, id: string) {
    if (!/^sess_[\w-]+$/.test(id) || !/^user_[\w-]+$/.test(owner)) return false
    const record = await request('sessions/' + id)
    if (!record) return false
    const current = session.parse(record)
    return current.id === id && current.user_id === owner && current.status === 'active' && !current.actor
  }

  async function remove(owner: string) {
    if (!/^user_[\w-]+$/.test(owner)) throw new Error('INVALID_OWNER')
    // Repeating DELETE after a lost response may find the user already gone.
    const result = await request('users/' + owner, 'DELETE')
    if (result) z.object({ id: z.literal(owner), deleted: z.literal(true) }).parse(result)

    // Verify the result, including sessions on other devices. If a session
    // survived, revoke it and require a subsequent empty read before success.
    const path = 'sessions?user_id=' + owner + '&status=active&paginated=true&limit=5'
    for (let pass = 0; pass < 2; pass++) {
      const { total_count, data } = list.parse(await request(path))
      if (!total_count && !data.length) return
      if (!data.length || pass) break
      await Promise.all(data.map(async (row) => {
        if (row.user_id !== owner || !/^sess_[\w-]+$/.test(row.id)) throw new Error('INVALID_SESSION')
        await request('sessions/' + row.id + '/revoke', 'POST')
      }))
    }
    throw new Error('ACTIVE_SESSIONS')
  }

  return { active, remove }
}
