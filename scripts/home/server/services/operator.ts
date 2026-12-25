export function operatorStatus(auth: { isAuthenticated: boolean, userId?: string | null } | undefined, ids: unknown) {
  if (!auth?.isAuthenticated || !auth.userId) return 401
  if (typeof ids !== 'string' || !ids.split(',').some(id => id.trim() === auth.userId)) return 403
  return 200
}
