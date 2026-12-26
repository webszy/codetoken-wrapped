import { attributeTask } from './referral.ts'
import { ownerRequest } from '../../owner-request.ts'
import { readJson } from '../../request.ts'
import { deleteReport } from '../../report-deletion.ts'
import { deleteAccount } from '../../account-deletion.ts'
import { clerkAccount } from '../../clerk-account.ts'
import { drizzle } from 'drizzle-orm/d1'
import { z } from 'zod'
import { collection, createLetterTask, renewLetterTask } from '../../letters/owner.ts'
import { products } from '../../letters/scope.ts'
import { reportHistory, reportOverviews } from './report-access.ts'
import { changeSharing, reviewLetters, sharingBody } from './sharing.ts'
import { getReportBody } from './report-body.ts'
import { cancelTask, createTask, getTask, reissueToken, ReportConflict } from './report-tasks.ts'

const ownerBodyLimit = 1024
const previousCreateBody = z.strictObject({ agent: z.enum(products) })
const createBody = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('create'), agent: z.enum(products) }),
  z.strictObject({ operation: z.literal('regenerate'), agent: z.enum(products), reportId: z.uuidv4() }),
])
const renewBody = z.strictObject({ tokenVersion: z.int().positive() })

const letterBody = z.strictObject({ version: z.int().positive(), agent: z.enum(products) })
function positiveId(value: string) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value))
}

type Action = 'deleteAccount' | 'sharing' | 'reviewLetters' | 'deleteReport' | 'overview' | 'history' | 'report' | 'create' | 'status' | 'reissue' | 'letters' | 'createLetter' | 'renewLetter' | 'replaceLetter' | 'cancel'

export function taskEndpoint(action: Action) {
  const readOnly = ['overview', 'history', 'report', 'status', 'letters', 'reviewLetters'].includes(action)
  return defineEventHandler(async (event) => {
    setResponseHeader(event, 'Cache-Control', 'private, no-store')
    setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
    function failure(status: number, code: string) {
      setResponseStatus(event, status)
      return { success: false, data: null, code }
    }

    try {
      const auth = event.context.auth?.({ acceptsToken: 'session_token' })
      if (!auth?.isAuthenticated || !auth.userId) return failure(401, 'UNAUTHORIZED')
      if (event.path.includes('?')) return failure(400, 'INVALID_REQUEST')
      const id = getRouterParam(event, 'id') ?? ''
      if (!['create', 'overview', 'deleteAccount'].includes(action) && !z.uuidv4().safeParse(id).success) return failure(404, 'NOT_FOUND')

      let request: Request | undefined
      if (!readOnly) {
        const origin = getRequestHeader(event, 'origin')
        if (origin !== 'https://wrapped.codetoken.cloud') return failure(403, 'INVALID_ORIGIN')
        if (getRequestHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
          return failure(415, 'JSON_REQUIRED')
        }
        request = ownerRequest(event.context.cloudflare?.request)
        if (!request) return failure(400, 'INVALID_REQUEST')
        const length = request.headers.get('content-length')
        if (length !== null && !/^\d+$/.test(length)) return failure(400, 'INVALID_REQUEST')
        if (Number(length) > ownerBodyLimit) return failure(413, 'REQUEST_TOO_LARGE')
      }

      const env = event.context.cloudflare?.env
      const limiter = readOnly ? env?.TASK_READ : env?.TASK_MUTATE
      if (!limiter) return failure(503, 'SERVICE_UNAVAILABLE')
      if (!(await limiter.limit({ key: auth.userId })).success) {
        setResponseHeader(event, 'Retry-After', 60)
        return failure(429, 'RATE_LIMITED')
      }
      const binding = event.context.cloudflare?.env?.WRAPPED_DB
      if (!binding?.batch || !binding.prepare) return failure(503, 'SERVICE_UNAVAILABLE')
      let body: unknown
      if (request) {
        const parsed = await readJson(request, ownerBodyLimit, 'REQUEST_TOO_LARGE')
        if (parsed instanceof Response) return parsed.status === 413
          ? failure(413, 'REQUEST_TOO_LARGE') : failure(400, 'INVALID_REQUEST')
        body = parsed.input
        if (auth.sessionClaims?.exp && auth.sessionClaims.exp <= Date.now() / 1000) return failure(401, 'UNAUTHORIZED')
        if (body && typeof body === 'object' && Object.hasOwn(body, '__proto__')) return failure(400, 'INVALID_REQUEST')
      }
      if (action === 'deleteAccount') {
        if (!z.strictObject({ confirmation: z.literal('DELETE') }).safeParse(body).success) return failure(400, 'INVALID_REQUEST')
        const token = await auth.getToken()
        if (!token || !auth.sessionId || auth.actor || getRequestHeader(event, 'authorization') !== 'Bearer ' + token) {
          return failure(401, 'UNAUTHORIZED')
        }
        if (!auth.has({ reverification: 'strict_mfa' })) return failure(403, 'REVERIFICATION_REQUIRED')
        const clerk = clerkAccount(env)
        if (!await clerk.active(auth.userId, auth.sessionId)) return failure(401, 'UNAUTHORIZED')
        const status = await deleteAccount(binding, auth.userId, clerk.remove)
        if (status !== 'deleted') {
          setResponseHeader(event, 'Retry-After', 60)
          return failure(503, 'DELETION_PENDING')
        }
        return { success: true, data: { status } }
      }
      if (action === 'reviewLetters') {
        const data = await reviewLetters(binding, auth.userId, id)
        return data ? { success: true, data } : failure(404, 'NOT_FOUND')
      }
      if (action === 'sharing') {
        const input = sharingBody.safeParse(body)
        if (!input.success) return failure(400, 'INVALID_REQUEST')
        const data = await changeSharing(binding, auth.userId, id, input.data)
        return data ? { success: true, data } : failure(404, 'NOT_FOUND')
      }
      if (action === 'deleteReport') {
        if (!z.strictObject({ confirm: z.literal(true) }).safeParse(body).success) return failure(400, 'INVALID_REQUEST')
        const data = await deleteReport(binding, auth.userId, id)
        if (!data) return failure(404, 'NOT_FOUND')
        setResponseStatus(event, data.status === 'deleted' ? 200 : 202)
        return { success: true, data }
      }
      if (action === 'overview') {
        const reports = await reportOverviews(binding, auth.userId)
        if (getRequestHeader(event, 'x-report-view') === 'list') return { success: true, data: reports }
        if (reports.length > 1) return failure(409, 'REPORT_SELECTION_REQUIRED')
        return { success: true, data: reports[0] ?? null }
      }
      if (action === 'history') {
        const before = getRequestHeader(event, 'x-before-version')
        if (before !== undefined && !positiveId(before)) return failure(400, 'INVALID_REQUEST')
        const data = await reportHistory(binding, auth.userId, id, before === undefined ? undefined : Number(before))
        return data ? { success: true, data } : failure(404, 'NOT_FOUND')
      }
      if (action === 'report') {
        const taskId = getRequestHeader(event, 'x-report-task') ?? ''
        const rawVersion = getRouterParam(event, 'version') ?? ''
        const version = Number(rawVersion)
        if (!z.uuidv4().safeParse(taskId).success || !positiveId(rawVersion)) {
          return failure(404, 'NOT_FOUND')
        }
        const saved = getRequestHeader(event, 'x-report-view') === 'saved'
        const data = await getReportBody(binding, auth.userId, id, version, taskId, saved)
        return data ? { success: true, data } : failure(404, 'NOT_FOUND')
      }
      if (action === 'letters') {
        const version = getRequestHeader(event, 'x-report-version')
        const taskId = getRequestHeader(event, 'x-report-task')
        if ((version !== undefined || taskId !== undefined)
          && (!positiveId(version ?? '') || !z.uuidv4().safeParse(taskId).success)) return failure(404, 'NOT_FOUND')
        const saved = version && taskId ? { version: Number(version), taskId } : undefined
        const data = await collection(binding, auth.userId, id, saved)
        return data ? { success: true, data } : failure(404, 'NOT_FOUND')
      }
      if (action === 'createLetter') {
        const parsed = letterBody.safeParse(body)
        if (!parsed.success) return failure(400, 'INVALID_REQUEST')
        const data = await createLetterTask(binding, auth.userId, id, parsed.data.version, parsed.data.agent)
        if (data.error) return failure(data.error === 'NOT_FOUND' ? 404 : 409, data.error)
        setResponseStatus(event, data.reused ? 200 : 201)
        return { success: true, data }
      }
      if (action === 'renewLetter' || action === 'replaceLetter') {
        const parsed = renewBody.safeParse(body)
        if (!parsed.success) return failure(400, 'INVALID_REQUEST')
        const data = await renewLetterTask(binding, auth.userId, id, parsed.data.tokenVersion,
          action === 'replaceLetter' ? 'replace' : 'renew')
        if (data.error) return failure(data.error === 'NOT_FOUND' ? 404 : 409, data.error)
        return { success: true, data }
      }
      const db = drizzle(binding)
      if (action === 'create') {
        // Older clients did not distinguish creating from regenerating.
        if (previousCreateBody.safeParse(body).success) {
          setResponseHeader(event, 'X-Wrapped-Recovery', 'CLIENT_UPDATE_REQUIRED')
          return failure(400, 'INVALID_REQUEST')
        }
        const parsed = createBody.safeParse(body)
        if (!parsed.success) return failure(400, 'INVALID_REQUEST')
        const target = parsed.data.operation === 'regenerate' ? parsed.data.reportId : undefined
        const data = await createTask(db, auth.userId, parsed.data.agent, new Date(), target)
        setResponseStatus(event, data.reused ? 200 : 201)
        if (!data.reused) {
          try {
            const source = getRequestHeader(event, 'x-wrapped-referral')
            if (source) {
              const job = attributeTask(binding, source, data.taskId, auth.userId, getCookie(event, '__Host-wrapped-visitor'))
              event.waitUntil(job.catch(() => { console.warn('referral_unavailable') }))
            }
          }
          catch { /* Optional attribution cannot change task creation. */ }
        }
        return { success: true, data }
      }
      if (action === 'status') {
        const data = await getTask(db, auth.userId, id)
        return data ? { success: true, data } : failure(404, 'NOT_FOUND')
      }
      const parsed = renewBody.safeParse(body)
      if (!parsed.success) return failure(400, 'INVALID_REQUEST')
      const data = action === 'cancel'
        ? await cancelTask(db, auth.userId, id, parsed.data.tokenVersion)
        : await reissueToken(db, auth.userId, id, parsed.data.tokenVersion)
      if (data.error) return failure(data.error === 'NOT_FOUND' ? 404 : 409, data.error)
      return { success: true, data }
    }
    catch (error) {
      if (error instanceof ReportConflict) return failure(409, 'REPORT_CONFLICT')
      // Database/SDK exceptions can contain SQL parameters or request metadata.
      return failure(503, 'SERVICE_UNAVAILABLE')
    }
  })
}
