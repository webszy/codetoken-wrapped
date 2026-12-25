export type UploadEnv = Pick<WrappedEnv, 'WRAPPED_DB' | 'REPORT_QUEUE' | 'UPLOAD_IP' | 'UPLOAD_TASK' | 'UPLOAD_ADMISSION'>
export const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }

export function failure(status: number, code: string, seconds?: number) {
  return Response.json({ success: false, data: null, code }, {
    status, headers: seconds ? { ...headers, 'Retry-After': String(seconds) } : headers,
  })
}

export async function readJson(request: Request, limit: number, code: string) {
  const reader = request.body?.getReader()
  if (!reader) return failure(400, 'INVALID_JSON')
  const bytes = new Uint8Array(limit)
  let length = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (length + value.length > limit) {
        await reader.cancel().catch(() => {})
        return failure(413, code)
      }
      bytes.set(value, length)
      length += value.length
    }
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes.subarray(0, length))
    return { input: JSON.parse(text) as unknown, length }
  }
  catch { return failure(400, 'INVALID_JSON') }
  finally { reader.releaseLock() }
}
