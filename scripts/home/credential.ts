import type { tasks } from './server/database/schema.ts'

type Scope = Pick<typeof tasks.$inferSelect, 'id' | 'clerkUserId' | 'year' | 'agent'>
export const lifetimeSeconds = 30 * 60

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function digest(scope: Scope, token: string) {
  const input = JSON.stringify([scope.id, scope.clerkUserId, scope.year, scope.agent, token])
  return sha256(input)
}

export async function sha256(input: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return hex(new Uint8Array(bytes))
}

export function accountHash(owner: string) {
  return sha256(JSON.stringify(['account-deletion', owner]))
}

// Keep the historical, report-scoped key identical for writes and erasure.
export function visitorHash(target: string, visitor: { userId: string } | { anonymous: string }) {
  return sha256(JSON.stringify([target, visitor]))
}

export function randomToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)))
}

export async function issue(scope: Scope, now: Date) {
  const token = 'ctw1_' + randomToken()
  const tokenHash = await digest(scope, token)
  const expiresAt = new Date(now.getTime() + lifetimeSeconds * 1000)
  return { token, tokenHash, expiresAt }
}
