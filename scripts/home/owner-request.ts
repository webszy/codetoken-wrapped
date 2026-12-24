// Nitro's cloudflare-module adapter buffers payload methods before H3 auth.
// Its platform context retains the exact incoming Request. Hand it an empty
// body and keep the original stream request-local across the two bundles.
const original = Symbol.for('wrapped.owner.request')
type OwnerRequest = Request & { [original]?: Request }

export function forNitro(request: Request<unknown, IncomingRequestCfProperties>) {
  if (!['POST', 'DELETE', 'PUT', 'PATCH'].includes(request.method)) return request
  const headers = new Headers(request.headers)
  headers.delete('content-length')
  headers.delete('transfer-encoding')
  const shell = new Request(request.url, { cf: request.cf, method: request.method, headers, redirect: request.redirect, signal: request.signal })
  Object.defineProperty(shell, original, { value: request })
  return shell
}

export function ownerRequest(shell?: OwnerRequest) {
  return shell?.[original]
}
