import Stripe from 'stripe'
import { and, eq, lt, or, sql } from 'drizzle-orm'
import type { Database } from '../database/client'
import { billingOrders, billingWebhookEvents } from '../database/schema'
import { hashWebhookPayload } from '../utils/zBilling/application/handle-webhook'
import { applyCheckoutCompleted, applyDisputeCreated, applyRefundCreated } from './billing-fulfillment'

type Bindings = { APP_ENVIRONMENT?: string, STRIPE_SECRET_KEY?: string, STRIPE_WEBHOOK_SECRET?: string }
const maxBodyBytes = 512 * 1024
const leaseMs = 5 * 60 * 1000

function objectId(value: string | { id: string } | null) {
  return typeof value === 'string' ? value : value?.id
}

function requireApplied(result: { ok: true } | { ok: false, errorCode: string }) {
  if (!result.ok) throw new Error(result.errorCode)
}

async function applySession(db: Database, session: Stripe.Checkout.Session, type: string, confirmedAt: Date) {
  if (session.object !== 'checkout.session' || !session.id?.startsWith('cs_')) throw new Error('CHECKOUT_SESSION_INVALID')
  if (session.mode !== 'payment') return
  if (type === 'checkout.session.expired' || type === 'checkout.session.async_payment_failed') {
    if (session.payment_status !== 'unpaid') throw new Error('CHECKOUT_STATUS_MISMATCH')
    const [order] = await db.select({ id: billingOrders.id }).from(billingOrders).where(and(
      eq(billingOrders.provider, 'stripe'), eq(billingOrders.providerCheckoutId, session.id),
    )).limit(1)
    if (!order) throw new Error('ORDER_NOT_FOUND')
    const now = new Date()
    const terminal = type === 'checkout.session.expired'
      ? { status: 'expired' as const, expiredAt: now }
      : { status: 'failed' as const, failedAt: now }
    await db.update(billingOrders).set({ ...terminal, updatedAt: now }).where(and(
      eq(billingOrders.id, order.id), eq(billingOrders.status, 'pending'),
    ))
    return
  }
  if (session.payment_status === 'unpaid' && type === 'checkout.session.completed') return
  const intent = objectId(session.payment_intent)
  if (session.payment_status !== 'paid' || !intent || !Number.isSafeInteger(session.amount_total)
    || !session.amount_total || session.amount_total <= 0 || !session.currency) throw new Error('PAYMENT_NOT_CONFIRMED')
  requireApplied(await applyCheckoutCompleted(db, { confirmedAt, checkout: {
    checkoutId: session.id, providerOrderId: intent, orderStatus: 'paid',
    amount: session.amount_total, currency: session.currency.toUpperCase(), requestId: session.client_reference_id,
  } }, 'stripe'))
}

async function reconcileRefunds(db: Database, stripe: Stripe, chargeId: string, live: boolean, expectedRefundId?: string) {
  const charge = await stripe.charges.retrieve(chargeId)
  const intent = objectId(charge.payment_intent)
  if (!intent || charge.id !== chargeId || charge.livemode !== live || !charge.paid) throw new Error('CHARGE_MISMATCH')
  // The embedded charge.refunds list can be truncated. Reconcile by stable refund ID across pages and retries.
  let found = false
  for await (const refund of stripe.refunds.list({ charge: chargeId, limit: 100 })) {
    if (objectId(refund.charge) !== chargeId || refund.currency !== charge.currency
      || (refund.payment_intent && objectId(refund.payment_intent) !== intent)) throw new Error('REFUND_MISMATCH')
    if (!expectedRefundId || refund.id === expectedRefundId) found = true
    if (refund.status !== 'succeeded') continue
    if (!Number.isSafeInteger(refund.amount) || refund.amount <= 0) throw new Error('REFUND_AMOUNT_INVALID')
    requireApplied(await applyRefundCreated(db, { refund: {
      status: 'succeeded', providerRefundId: refund.id, providerOrderId: intent, providerTransactionId: charge.id,
      refundAmount: refund.amount, providerPaidAmount: charge.amount_captured, currency: charge.currency.toUpperCase(), reasonCode: refund.reason,
    } }, 'stripe'))
  }
  if (!found) throw new Error('REFUND_HISTORY_INCOMPLETE')
}

async function dispatch(db: Database, stripe: Stripe, event: Stripe.Event) {
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired':
      return applySession(db, event.data.object, event.type, new Date(event.created * 1000))
    case 'refund.created':
    case 'refund.updated':
    case 'refund.failed': {
      const refund = event.data.object
      const chargeId = objectId(refund.charge)
      if (!chargeId) throw new Error('REFUND_CHARGE_MISSING')
      return reconcileRefunds(db, stripe, chargeId, event.livemode, refund.id)
    }
    case 'charge.refunded':
      return reconcileRefunds(db, stripe, event.data.object.id, event.livemode)
    case 'charge.dispute.created': {
      const dispute = event.data.object
      const chargeId = objectId(dispute.charge)
      if (!chargeId) throw new Error('DISPUTE_CHARGE_MISSING')
      const charge = await stripe.charges.retrieve(chargeId)
      const intent = objectId(charge.payment_intent)
      if (!intent || charge.livemode !== event.livemode || charge.id !== chargeId || charge.currency !== dispute.currency
        || (dispute.payment_intent && objectId(dispute.payment_intent) !== intent)) throw new Error('DISPUTE_PAYMENT_MISMATCH')
      requireApplied(await applyDisputeCreated(db, { dispute: {
        providerDisputeId: dispute.id, providerOrderId: intent, providerTransactionId: chargeId,
        amount: dispute.amount, currency: dispute.currency.toUpperCase(),
      } }, 'stripe'))
    }
  }
}

async function processEvent(db: Database, stripe: Stripe, event: Stripe.Event, payloadHash: string) {
  const now = new Date()
  const identity = and(eq(billingWebhookEvents.provider, 'stripe'), eq(billingWebhookEvents.providerEventId, event.id))
  // One delivery owns an attempt. A failed or abandoned attempt can be reclaimed.
  const [claim] = await db.insert(billingWebhookEvents).values({
    id: crypto.randomUUID(), provider: 'stripe', providerEventId: event.id, eventType: event.type,
    payloadHash, status: 'processing', attemptCount: 1, createdAt: now, updatedAt: now,
  }).onConflictDoUpdate({
    target: [billingWebhookEvents.provider, billingWebhookEvents.providerEventId],
    set: { status: 'processing', attemptCount: sql`${billingWebhookEvents.attemptCount} + 1`, updatedAt: now, errorCode: null },
    setWhere: and(eq(billingWebhookEvents.eventType, event.type), or(eq(billingWebhookEvents.status, 'failed'),
      and(eq(billingWebhookEvents.status, 'processing'), lt(billingWebhookEvents.updatedAt, new Date(now.getTime() - leaseMs))))),
  }).returning({ attempt: billingWebhookEvents.attemptCount })
  if (!claim) {
    const [existing] = await db.select().from(billingWebhookEvents).where(identity).limit(1)
    return existing?.status === 'processed' && existing.eventType === event.type ? 200 : 500
  }
  let errorCode: string | null = null
  try {
    if (event.api_version && !['2024-06-20', '2025-03-31.basil', '2026-09-30.endive', '2026-10-28.endive'].includes(event.api_version)) {
      throw new Error('UNSUPPORTED_API_VERSION')
    }
    await dispatch(db, stripe, event)
  }
  catch (error) {
    errorCode = error instanceof Error && /^[A-Z_]{1,64}$/.test(error.message) ? error.message : 'PROCESSING_FAILED'
  }
  const finished = new Date()
  const rows = await db.update(billingWebhookEvents).set({
    status: errorCode ? 'failed' : 'processed', errorCode, updatedAt: finished, processedAt: errorCode ? null : finished,
  }).where(and(identity, eq(billingWebhookEvents.status, 'processing'), eq(billingWebhookEvents.attemptCount, claim.attempt))).returning({ id: billingWebhookEvents.id })
  return !errorCode && rows.length ? 200 : 500
}

export async function receiveStripeWebhook(rawBody: string, signature: string | undefined, env: Bindings, database: () => Database) {
  const secret = env.STRIPE_SECRET_KEY?.trim()
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim()
  const live = env.APP_ENVIRONMENT === 'production'
  if (!secret || !webhookSecret?.startsWith('whsec_') || !/^(sk|rk)_(test|live)_[a-zA-Z0-9]+$/.test(secret)
    || secret.split('_')[1] !== (live ? 'live' : 'test')) return 503
  if (new TextEncoder().encode(rawBody).length > maxBodyBytes) return 413
  if (!signature || !rawBody) return 400
  const stripe = new Stripe(secret, { apiVersion: '2026-10-28.endive', httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 0, timeout: 20_000, telemetry: false })
  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret, undefined, Stripe.createSubtleCryptoProvider())
  }
  catch { return 400 }
  if (event.livemode !== live || event.object !== 'event' || !/^evt_[a-zA-Z0-9_]+$/.test(event.id)
    || typeof event.type !== 'string' || !event.data?.object) return 400
  try { return await processEvent(database(), stripe, event, await hashWebhookPayload(rawBody)) }
  catch { return 503 }
}
