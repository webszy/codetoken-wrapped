import { and, eq } from 'drizzle-orm'
import { runDatabaseOperation, type Database } from '../../database/client'
import { billingWebhookEvents } from '../../database/schema'
import { applyCheckoutCompleted, applyRefundCreated, applyDisputeCreated } from '../../services/billing-fulfillment'
import { isUniqueConstraintError } from '../../utils/zBilling/domain/order'
import { verifyAndNormalizeCreemWebhook, type NormalizedCreemWebhookEvent } from '../../utils/zBilling/application/handle-webhook'

type ServerEvent = Parameters<typeof getRequestURL>[0]

interface CloudflareWebhookEnv {
  cloudflare?: {
    env?: {
      CREEM_WEBHOOK_SECRET?: unknown
    }
  }
}

type WebhookEventRow = typeof billingWebhookEvents.$inferSelect

function getCreemWebhookSecret(event: ServerEvent): string | null {
  const context = event.context as typeof event.context & CloudflareWebhookEnv
  const secret = context.cloudflare?.env?.CREEM_WEBHOOK_SECRET
  if (typeof secret !== 'string' || secret.trim().length === 0) {
    return null
  }
  return secret.trim()
}

async function findWebhookEvent(
  database: Database,
  providerEventId: string,
): Promise<WebhookEventRow | null> {
  const rows = await database
    .select()
    .from(billingWebhookEvents)
    .where(
      and(
        eq(billingWebhookEvents.provider, 'creem'),
        eq(billingWebhookEvents.providerEventId, providerEventId),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

async function registerWebhookEvent(
  database: Database,
  event: NormalizedCreemWebhookEvent,
): Promise<{ row: WebhookEventRow, isNew: boolean }> {
  const existing = await findWebhookEvent(database, event.providerEventId)
  if (existing) {
    return { row: existing, isNew: false }
  }

  const now = new Date()
  const id = crypto.randomUUID()

  try {
    const [inserted] = await database
      .insert(billingWebhookEvents)
      .values({
        id,
        provider: 'creem',
        providerEventId: event.providerEventId,
        eventType: event.eventType,
        status: 'received',
        payloadHash: event.payloadHash,
        attemptCount: 0,
        errorCode: null,
        createdAt: now,
        processedAt: null,
        updatedAt: now,
      })
      .returning()

    if (!inserted) {
      throw new Error('WEBHOOK_EVENT_INSERT_FAILED')
    }
    return { row: inserted, isNew: true }
  }
  catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error
    }
    const winner = await findWebhookEvent(database, event.providerEventId)
    if (!winner) {
      throw new Error('WEBHOOK_EVENT_RACE_LOST', { cause: error })
    }
    return { row: winner, isNew: false }
  }
}

async function markWebhookEvent(
  database: Database,
  eventId: string,
  update: {
    status: 'processing' | 'processed' | 'failed'
    attemptCount: number
    errorCode?: string | null
  },
): Promise<void> {
  const now = new Date()
  await database
    .update(billingWebhookEvents)
    .set({
      status: update.status,
      attemptCount: update.attemptCount,
      errorCode: update.errorCode ?? null,
      processedAt: update.status === 'processed' ? now : null,
      updatedAt: now,
    })
    .where(eq(billingWebhookEvents.id, eventId))
}

async function processNormalizedEvent(
  database: Database,
  event: NormalizedCreemWebhookEvent,
  webhookRow: WebhookEventRow,
): Promise<{ httpStatus: number }> {
  // Already processed — acknowledge without re-applying.
  if (webhookRow.status === 'processed') {
    return { httpStatus: 200 }
  }

  const nextAttempt = webhookRow.attemptCount + 1
  await markWebhookEvent(database, webhookRow.id, {
    status: 'processing',
    attemptCount: nextAttempt,
  })

  if (event.kind === 'unsupported') {
    await markWebhookEvent(database, webhookRow.id, {
      status: 'processed',
      attemptCount: nextAttempt,
      errorCode: null,
    })
    return { httpStatus: 200 }
  }

  let applied: { ok: true } | { ok: false, errorCode: string }
  if (event.kind === 'checkout.completed') {
    applied = await applyCheckoutCompleted(database, event)
  }
  else if (event.kind === 'refund.created') {
    applied = await applyRefundCreated(database, event)
  }
  else {
    applied = await applyDisputeCreated(database, event)
  }

  if (!applied.ok) {
    await markWebhookEvent(database, webhookRow.id, {
      status: 'failed',
      attemptCount: nextAttempt,
      errorCode: applied.errorCode,
    })
    // Non-2xx so Creem retries when safe application was not possible.
    return { httpStatus: 409 }
  }

  await markWebhookEvent(database, webhookRow.id, {
    status: 'processed',
    attemptCount: nextAttempt,
    errorCode: null,
  })
  return { httpStatus: 200 }
}

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')

  const secret = getCreemWebhookSecret(event)
  if (!secret) {
    console.error('[webhooks/creem] CREEM_WEBHOOK_SECRET is not configured')
    setResponseStatus(event, 503)
    return { ok: false }
  }

  const rawBody = await readRawBody(event, 'utf8')
  if (typeof rawBody !== 'string' || rawBody.length === 0) {
    setResponseStatus(event, 400)
    return { ok: false }
  }

  const signatureHeader = getHeader(event, 'creem-signature')
    ?? getHeader(event, 'Creem-Signature')

  const verified = await verifyAndNormalizeCreemWebhook({
    rawBody,
    signatureHeader: typeof signatureHeader === 'string' ? signatureHeader : undefined,
    webhookSecret: secret,
  })

  if (!verified.ok) {
    // Invalid signatures must not create events or alter orders.
    const status = verified.reason === 'invalid_signature' ? 401 : 400
    setResponseStatus(event, status)
    return { ok: false }
  }

  try {
    const result = await runDatabaseOperation(event, async (database) => {
      const registered = await registerWebhookEvent(database, verified.event)
      return processNormalizedEvent(database, verified.event, registered.row)
    })

    setResponseStatus(event, result.httpStatus)
    return { ok: result.httpStatus >= 200 && result.httpStatus < 300 }
  }
  catch (error) {
    console.error('[webhooks/creem] processing failed', {
      name: error instanceof Error ? error.name : typeof error,
    })
    setResponseStatus(event, 500)
    return { ok: false }
  }
})
