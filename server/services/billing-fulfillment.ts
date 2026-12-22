import { and, eq, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import type { Database } from '../database/client'
import {
  billingDisputes,
  billingOrders,
  billingRefundCreditAdjustments,
  billingRefunds,
  entitlementGrants,
  entitlementTransactions,
} from '../database/schema'
import type {
  BillingProvider,
  EntitlementSnapshot,
  EntitlementSnapshotItem,
} from '../types/billing'
import type { CreemCheckoutCompletedFacts, CreemRefundCreatedFacts, CreemDisputeCreatedFacts } from '../utils/zBilling/application/handle-webhook'
import {
  evaluateCheckoutCompletedAgainstOrder,
} from '../utils/zBilling/domain/order'
import {
  buildLocalDisputeId,
  buildLocalRefundId,
  buildRefundCreditAdjustmentId,
  buildRefundRevokeTransactionIds,
  planGrantRefundReversal,
  resolveOrderRefundStatus,
} from '../utils/zBilling/domain/refund'

type BillingOrderRow = typeof billingOrders.$inferSelect
type EntitlementGrantRow = typeof entitlementGrants.$inferSelect
type EntitlementTransactionRow = typeof entitlementTransactions.$inferSelect

const PURCHASE_PERIOD_KEY = 'purchase'
const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * D1/SQLite integer timestamps store whole seconds. Normalize before writing or
 * comparing so fulfillment verification does not fail on millisecond noise.
 */
export function toSqliteTimestamp(date: Date): Date {
  return new Date(Math.floor(date.getTime() / 1000) * 1000)
}

/** Expected grant row derived from a paid local order (deterministic identity). */
export interface ExpectedCreditGrant {
  id: string
  userId: string
  entitlementKey: string
  entitlementType: 'consumable'
  sourceType: 'order'
  sourceId: string
  periodKey: typeof PURCHASE_PERIOD_KEY
  grantedQuantity: number
  remainingQuantity: number
  effectiveAt: Date
  expiresAt: Date
  status: 'active'
}

/** Expected positive grant ledger row for the order-derived grant. */
export interface ExpectedCreditGrantTransaction {
  id: string
  userId: string
  grantId: string
  transactionType: 'grant'
  quantity: number
  sourceType: 'order'
  sourceId: string
  balanceBefore: 0
  balanceAfter: number
  idempotencyKey: string
}

export interface ExpectedOrderCreditFulfillment {
  grant: ExpectedCreditGrant
  transaction: ExpectedCreditGrantTransaction
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number'
    && Number.isInteger(value)
    && value > 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Guarded refund writes deliberately violate a check constraint if the order
 * version or grant balance changed after the read. D1 rolls the whole batch
 * back; report that expected race as retryable rather than accepting stale math.
 */
function isRefundConcurrencyConflict(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; current && depth < 6; depth += 1) {
    if (current instanceof Error) {
      const message = current.message.toLowerCase()
      if (
        message.includes('billing_orders_refund_version_check')
        || message.includes('entitlement_grants_quantity_check')
      ) {
        return true
      }
      current = current.cause
      continue
    }
    if (typeof current === 'object' && current !== null && 'message' in current) {
      const message = (current as { message?: unknown }).message
      if (
        typeof message === 'string'
        && (
          message.toLowerCase().includes('billing_orders_refund_version_check')
          || message.toLowerCase().includes('entitlement_grants_quantity_check')
        )
      ) {
        return true
      }
    }
    break
  }
  return false
}

/**
 * Stable grant primary key from the grant source tuple.
 * Must never be regenerated randomly across retries.
 */
export function buildOrderCreditGrantId(
  orderId: string,
  entitlementKey: string,
  periodKey: string = PURCHASE_PERIOD_KEY,
): string {
  return `eg:order:${orderId}:${entitlementKey}:${periodKey}`
}

/**
 * Stable grant-transaction identity + ledger idempotency key.
 */
export function buildOrderCreditGrantTransactionIds(
  orderId: string,
  entitlementKey: string,
  periodKey: string = PURCHASE_PERIOD_KEY,
): { id: string, idempotencyKey: string } {
  const base = `order:${orderId}:${entitlementKey}:${periodKey}:grant`
  return {
    id: `et:${base}`,
    idempotencyKey: `entitlement:${base}`,
  }
}

function parseSupportedCreditSnapshotItem(
  snapshot: unknown,
):
  | { ok: true, item: EntitlementSnapshotItem & {
    entitlement_key: 'credits'
    entitlement_type: 'consumable'
    quantity: number
    grant_cadence: 'purchase'
    expiration_policy: 'fixed_duration'
    duration_days: number
  } }
  | { ok: false, errorCode: string } {
  if (!Array.isArray(snapshot) || snapshot.length !== 1) {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_INVALID' }
  }

  const raw = snapshot[0]
  if (!isRecord(raw)) {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_INVALID' }
  }

  if (raw.entitlement_key !== 'credits') {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_UNSUPPORTED' }
  }
  if (raw.entitlement_type !== 'consumable') {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_UNSUPPORTED' }
  }
  if (raw.grant_cadence !== 'purchase') {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_UNSUPPORTED' }
  }
  if (raw.expiration_policy !== 'fixed_duration') {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_UNSUPPORTED' }
  }
  if (!isPositiveInteger(raw.quantity)) {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_INVALID' }
  }
  if (!isPositiveInteger(raw.duration_days)) {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_INVALID' }
  }

  return {
    ok: true,
    item: {
      entitlement_key: 'credits',
      entitlement_type: 'consumable',
      quantity: raw.quantity,
      grant_cadence: 'purchase',
      expiration_policy: 'fixed_duration',
      duration_days: raw.duration_days,
    },
  }
}

/**
 * Convert a paid local order's immutable snapshot into expected grant + ledger
 * descriptors. Provider payload fields must never control quantity or expiry.
 */
export function buildExpectedOrderCreditFulfillment(input: {
  orderId: string
  userId: string
  entitlementSnapshot: EntitlementSnapshot | unknown
  paidAt: Date
}):
  | { ok: true, fulfillment: ExpectedOrderCreditFulfillment }
  | { ok: false, errorCode: string } {
  const parsed = parseSupportedCreditSnapshotItem(input.entitlementSnapshot)
  if (!parsed.ok) {
    return parsed
  }

  if (!(input.paidAt instanceof Date) || Number.isNaN(input.paidAt.getTime())) {
    return { ok: false, errorCode: 'ENTITLEMENT_PAID_AT_INVALID' }
  }

  const paidAt = toSqliteTimestamp(input.paidAt)
  const { item } = parsed
  const quantity = item.quantity
  const grantId = buildOrderCreditGrantId(input.orderId, item.entitlement_key)
  const txIds = buildOrderCreditGrantTransactionIds(
    input.orderId,
    item.entitlement_key,
  )
  const expiresAt = toSqliteTimestamp(
    new Date(paidAt.getTime() + item.duration_days * MS_PER_DAY),
  )

  if (Number.isNaN(expiresAt.getTime())) {
    return { ok: false, errorCode: 'ENTITLEMENT_SNAPSHOT_INVALID' }
  }

  const grant: ExpectedCreditGrant = {
    id: grantId,
    userId: input.userId,
    entitlementKey: item.entitlement_key,
    entitlementType: 'consumable',
    sourceType: 'order',
    sourceId: input.orderId,
    periodKey: PURCHASE_PERIOD_KEY,
    grantedQuantity: quantity,
    remainingQuantity: quantity,
    effectiveAt: paidAt,
    expiresAt,
    status: 'active',
  }

  const transaction: ExpectedCreditGrantTransaction = {
    id: txIds.id,
    userId: input.userId,
    grantId,
    transactionType: 'grant',
    quantity,
    sourceType: 'order',
    sourceId: input.orderId,
    balanceBefore: 0,
    balanceAfter: quantity,
    idempotencyKey: txIds.idempotencyKey,
  }

  return {
    ok: true,
    fulfillment: { grant, transaction },
  }
}

function sameInstant(left: Date | null | undefined, right: Date): boolean {
  if (!(left instanceof Date) || Number.isNaN(left.getTime())) {
    return false
  }
  return left.getTime() === right.getTime()
}

function grantMatchesExpected(
  row: EntitlementGrantRow,
  expected: ExpectedCreditGrant,
): boolean {
  return row.id === expected.id
    && row.userId === expected.userId
    && row.entitlementKey === expected.entitlementKey
    && row.entitlementType === expected.entitlementType
    && row.sourceType === expected.sourceType
    && row.sourceId === expected.sourceId
    && row.periodKey === expected.periodKey
    && row.grantedQuantity === expected.grantedQuantity
    && row.remainingQuantity === expected.remainingQuantity
    && sameInstant(row.effectiveAt, expected.effectiveAt)
    && sameInstant(row.expiresAt, expected.expiresAt)
    && row.status === expected.status
}

function transactionMatchesExpected(
  row: EntitlementTransactionRow,
  expected: ExpectedCreditGrantTransaction,
): boolean {
  return row.id === expected.id
    && row.userId === expected.userId
    && row.grantId === expected.grantId
    && row.transactionType === expected.transactionType
    && row.quantity === expected.quantity
    && row.sourceType === expected.sourceType
    && row.sourceId === expected.sourceId
    && row.balanceBefore === expected.balanceBefore
    && row.balanceAfter === expected.balanceAfter
    && row.idempotencyKey === expected.idempotencyKey
}

async function findOrderByProviderCheckoutId(
  database: Database,
  checkoutId: string,
  provider: BillingProvider,
): Promise<BillingOrderRow | null> {
  const rows = await database
    .select()
    .from(billingOrders)
    .where(
      and(
        eq(billingOrders.provider, provider),
        eq(billingOrders.providerCheckoutId, checkoutId),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

async function findOrderByProviderOrderId(
  database: Database,
  providerOrderId: string,
  provider: BillingProvider,
): Promise<BillingOrderRow | null> {
  const rows = await database
    .select()
    .from(billingOrders)
    .where(
      and(
        eq(billingOrders.provider, provider),
        eq(billingOrders.providerOrderId, providerOrderId),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

async function findGrantById(
  database: Database,
  grantId: string,
): Promise<EntitlementGrantRow | null> {
  const rows = await database
    .select()
    .from(entitlementGrants)
    .where(eq(entitlementGrants.id, grantId))
    .limit(1)
  return rows[0] ?? null
}

async function findTransactionByIdempotencyKey(
  database: Database,
  idempotencyKey: string,
): Promise<EntitlementTransactionRow | null> {
  const rows = await database
    .select()
    .from(entitlementTransactions)
    .where(eq(entitlementTransactions.idempotencyKey, idempotencyKey))
    .limit(1)
  return rows[0] ?? null
}

function grantInsertValues(expected: ExpectedCreditGrant, now: Date) {
  return {
    id: expected.id,
    userId: expected.userId,
    entitlementKey: expected.entitlementKey,
    entitlementType: expected.entitlementType,
    sourceType: expected.sourceType,
    sourceId: expected.sourceId,
    periodKey: expected.periodKey,
    grantedQuantity: expected.grantedQuantity,
    remainingQuantity: expected.remainingQuantity,
    effectiveAt: expected.effectiveAt,
    expiresAt: expected.expiresAt,
    status: expected.status,
    createdAt: now,
    updatedAt: now,
  }
}

function transactionInsertValues(
  expected: ExpectedCreditGrantTransaction,
  now: Date,
) {
  return {
    id: expected.id,
    userId: expected.userId,
    grantId: expected.grantId,
    transactionType: expected.transactionType,
    quantity: expected.quantity,
    sourceType: expected.sourceType,
    sourceId: expected.sourceId,
    balanceBefore: expected.balanceBefore,
    balanceAfter: expected.balanceAfter,
    idempotencyKey: expected.idempotencyKey,
    createdAt: now,
  }
}

/**
 * Ensure the expected grant and grant transaction exist, then verify material
 * fields. Conflict-ignore alone is never treated as success.
 */
export async function ensureOrderCreditFulfillment(
  database: Database,
  fulfillment: ExpectedOrderCreditFulfillment,
): Promise<{ ok: true } | { ok: false, errorCode: string }> {
  const now = new Date()
  const { grant, transaction } = fulfillment

  await database.batch([
    database
      .insert(entitlementGrants)
      .values(grantInsertValues(grant, now))
      .onConflictDoNothing(),
    database
      .insert(entitlementTransactions)
      .values(transactionInsertValues(transaction, now))
      .onConflictDoNothing(),
  ])

  return verifyOrderCreditFulfillment(database, fulfillment)
}

async function verifyOrderCreditFulfillment(
  database: Database,
  fulfillment: ExpectedOrderCreditFulfillment,
): Promise<{ ok: true } | { ok: false, errorCode: string }> {
  const grantRow = await findGrantById(database, fulfillment.grant.id)
  if (!grantRow) {
    return { ok: false, errorCode: 'ENTITLEMENT_GRANT_MISSING' }
  }
  if (!grantMatchesExpected(grantRow, fulfillment.grant)) {
    return { ok: false, errorCode: 'ENTITLEMENT_GRANT_MISMATCH' }
  }

  const transactionRow = await findTransactionByIdempotencyKey(
    database,
    fulfillment.transaction.idempotencyKey,
  )
  if (!transactionRow) {
    return { ok: false, errorCode: 'ENTITLEMENT_TRANSACTION_MISSING' }
  }
  if (!transactionMatchesExpected(transactionRow, fulfillment.transaction)) {
    return { ok: false, errorCode: 'ENTITLEMENT_TRANSACTION_MISMATCH' }
  }

  return { ok: true }
}

/**
 * Apply a verified checkout.completed event to the matching local order and
 * ensure its purchase credits + ledger entry exist before success.
 * Returns an error code when the event cannot safely be applied.
 */
export async function applyCheckoutCompleted(
  database: Database,
  event: { checkout: CreemCheckoutCompletedFacts, confirmedAt?: Date },
  provider: BillingProvider = 'creem',
): Promise<{ ok: true } | { ok: false, errorCode: string }> {
  const { checkout } = event
  const order = await findOrderByProviderCheckoutId(database, checkout.checkoutId, provider)

  if (!order) {
    return { ok: false, errorCode: 'ORDER_NOT_FOUND' }
  }

  const match = evaluateCheckoutCompletedAgainstOrder({
    order: {
      id: order.id,
      status: order.status,
      amount: order.amount,
      currency: order.currency,
      providerOrderId: order.providerOrderId,
    },
    checkout,
  })
  if (!match.ok) {
    return match
  }

  // Late completion after refund: verified no-op. Never reset status or regrant.
  if (
    (order.status === 'refunded' || order.status === 'partially_refunded')
    && order.providerOrderId === checkout.providerOrderId
  ) {
    return { ok: true }
  }

  // Already paid with the same provider order — repair missing entitlements.
  if (
    order.status === 'paid'
    && order.providerOrderId === checkout.providerOrderId
  ) {
    if (!(order.paidAt instanceof Date) || Number.isNaN(order.paidAt.getTime())) {
      return { ok: false, errorCode: 'ENTITLEMENT_PAID_AT_INVALID' }
    }

    const expected = buildExpectedOrderCreditFulfillment({
      orderId: order.id,
      userId: order.userId,
      entitlementSnapshot: order.entitlementSnapshot,
      paidAt: order.paidAt,
    })
    if (!expected.ok) {
      return expected
    }

    return ensureOrderCreditFulfillment(
      database,
      expected.fulfillment,
    )
  }

  // Validate the snapshot before mutating payment state so unsupported packs
  // never transition the order while leaving no grant path.
  const now = new Date()
  const candidatePaidAt = toSqliteTimestamp(order.paidAt ?? event.confirmedAt ?? now)
  const expected = buildExpectedOrderCreditFulfillment({
    orderId: order.id,
    userId: order.userId,
    entitlementSnapshot: order.entitlementSnapshot,
    paidAt: candidatePaidAt,
  })
  if (!expected.ok) {
    return expected
  }

  const { grant, transaction } = expected.fulfillment

  // One D1 batch transaction: conditional pending -> paid, grant, then ledger.
  // Grant before transaction preserves the FK order. On statement failure D1
  // rolls the batch back so paid is never committed without the credit rows.
  // Do not treat batch return as success — always re-read final state.
  await database.batch([
    database
      .update(billingOrders)
      .set({
        // Stripe failure and expiration events can race this batch. A lost claim
        // must roll back the subsequent grant inserts via the status CHECK.
        status: provider === 'stripe'
          ? sql`case when ${billingOrders.status} = 'pending' then 'paid' else 'concurrent_update' end`
          : 'paid',
        providerOrderId: checkout.providerOrderId,
        failureCode: null,
        paidAt: candidatePaidAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(billingOrders.id, order.id),
          eq(billingOrders.provider, provider),
          eq(billingOrders.providerCheckoutId, checkout.checkoutId),
          // Conditional update: only pending rows transition to paid.
          provider === 'creem' ? eq(billingOrders.status, 'pending') : undefined,
        ),
      )
      .returning({ id: billingOrders.id }),
    database
      .insert(entitlementGrants)
      .values(grantInsertValues(grant, now))
      .onConflictDoNothing(),
    database
      .insert(entitlementTransactions)
      .values(transactionInsertValues(transaction, now))
      .onConflictDoNothing(),
  ])

  // Re-read by provider Checkout ID. Rebuild expectations from the persisted
  // paidAt so a concurrent losing delivery cannot validate its speculative time.
  const latest = await findOrderByProviderCheckoutId(database, checkout.checkoutId, provider)
  if (
    latest
    && latest.status === 'paid'
    && latest.providerOrderId === checkout.providerOrderId
  ) {
    if (
      !(latest.paidAt instanceof Date)
      || Number.isNaN(latest.paidAt.getTime())
    ) {
      return { ok: false, errorCode: 'ENTITLEMENT_PAID_AT_INVALID' }
    }

    const repaired = buildExpectedOrderCreditFulfillment({
      orderId: latest.id,
      userId: latest.userId,
      entitlementSnapshot: latest.entitlementSnapshot,
      paidAt: latest.paidAt,
    })
    if (!repaired.ok) {
      return repaired
    }

    // ensure is conflict-safe repair for concurrent/partial rows, then verify.
    return ensureOrderCreditFulfillment(
      database,
      repaired.fulfillment,
    )
  }

  return { ok: false, errorCode: 'ORDER_UPDATE_FAILED' }
}

/**
 * Apply a verified refund.created event to the original paid order:
 * upsert refund, proportional revoke (clamped), shortfall audit, order status.
 */
export async function applyRefundCreated(
  database: Database,
  event: { refund: CreemRefundCreatedFacts },
  provider: BillingProvider = 'creem',
): Promise<{ ok: true } | { ok: false, errorCode: string }> {
  const { refund } = event
  const order = await findOrderByProviderOrderId(database, refund.providerOrderId, provider)
  if (!order) {
    return { ok: false, errorCode: 'ORDER_NOT_FOUND' }
  }

  if (
    order.status !== 'paid'
    && order.status !== 'partially_refunded'
    && order.status !== 'refunded'
  ) {
    return { ok: false, errorCode: 'ORDER_STATUS_NOT_APPLICABLE' }
  }

  if (order.currency.toUpperCase() !== refund.currency) {
    return { ok: false, errorCode: 'ORDER_CURRENCY_MISMATCH' }
  }

  let paidBase = order.providerPaidAmount
  if (paidBase == null) {
    paidBase = refund.providerPaidAmount
  }
  else if (paidBase !== refund.providerPaidAmount) {
    return { ok: false, errorCode: 'PROVIDER_PAID_AMOUNT_MISMATCH' }
  }

  if (provider === 'stripe' && order.amount !== paidBase) {
    return { ok: false, errorCode: 'ORDER_AMOUNT_MISMATCH' }
  }

  if (refund.refundAmount > paidBase) {
    return { ok: false, errorCode: 'REFUND_EXCEEDS_PAID_BASE' }
  }

  const refundId = buildLocalRefundId(provider, refund.providerRefundId)
  const existingRefundRows = await database
    .select()
    .from(billingRefunds)
    .where(
      and(
        eq(billingRefunds.provider, provider),
        eq(billingRefunds.providerRefundId, refund.providerRefundId),
      ),
    )
    .limit(1)
  const existingRefund = existingRefundRows[0]

  if (existingRefund) {
    if (
      existingRefund.orderId !== order.id
      || existingRefund.amount !== refund.refundAmount
      || existingRefund.currency !== refund.currency
      || existingRefund.status !== 'succeeded'
    ) {
      return { ok: false, errorCode: 'REFUND_RECORD_MISMATCH' }
    }
    // Duplicate delivery: adjustment rows must already exist for this refund.
    const adjustments = await database
      .select()
      .from(billingRefundCreditAdjustments)
      .where(eq(billingRefundCreditAdjustments.refundId, existingRefund.id))
    if (adjustments.length === 0) {
      // Partial prior write — fail for retry rather than double-apply money.
      return { ok: false, errorCode: 'REFUND_ADJUSTMENT_MISSING' }
    }
    return { ok: true }
  }

  const priorSucceeded = await database
    .select()
    .from(billingRefunds)
    .where(
      and(
        eq(billingRefunds.orderId, order.id),
        eq(billingRefunds.status, 'succeeded'),
      ),
    )

  const priorCumulative = priorSucceeded.reduce(
    (sum, row) => sum + row.amount,
    0,
  )
  const cumulativeRefund = priorCumulative + refund.refundAmount
  if (cumulativeRefund > paidBase) {
    return { ok: false, errorCode: 'REFUND_EXCEEDS_PAID_BASE' }
  }

  const grants = await database
    .select()
    .from(entitlementGrants)
    .where(
      and(
        eq(entitlementGrants.sourceType, 'order'),
        eq(entitlementGrants.sourceId, order.id),
      ),
    )

  const now = new Date()
  const plans = grants
    .filter(grant =>
      grant.entitlementType === 'consumable'
      && typeof grant.grantedQuantity === 'number'
      && grant.grantedQuantity > 0
      && typeof grant.remainingQuantity === 'number'
      && grant.remainingQuantity >= 0,
    )
    .map(grant => planGrantRefundReversal({
      grantId: grant.id,
      grantedQuantity: grant.grantedQuantity!,
      remainingQuantity: grant.remainingQuantity!,
      paidBase,
      priorCumulativeRefund: priorCumulative,
      cumulativeRefund,
    }))

  const nextStatus = resolveOrderRefundStatus({
    paidBase,
    cumulativeSucceededRefund: cumulativeRefund,
  })

  const statements: BatchItem<'sqlite'>[] = []

  // This must execute first. Each refund increments the local revision, so a
  // second delivery calculated from the same cumulative snapshot aborts the
  // whole D1 batch and retries from current rows.
  statements.push(
    database
      .update(billingOrders)
      .set({
        status: nextStatus,
        providerPaidAmount: paidBase,
        refundVersion: sql`case
          when ${billingOrders.refundVersion} = ${order.refundVersion}
          then ${billingOrders.refundVersion} + 1
          else -1
        end`,
        refundedAt: nextStatus === 'refunded'
          ? (order.refundedAt ?? now)
          : order.refundedAt,
        updatedAt: now,
      })
      .where(eq(billingOrders.id, order.id)),
  )

  statements.push(
    database.insert(billingRefunds).values({
      id: refundId,
      orderId: order.id,
      provider,
      providerRefundId: refund.providerRefundId,
      status: 'succeeded',
      amount: refund.refundAmount,
      currency: refund.currency,
      reasonCode: refund.reasonCode,
      createdAt: now,
      updatedAt: now,
      succeededAt: now,
      failedAt: null,
    }).onConflictDoNothing(),
  )

  for (const plan of plans) {
    const adjustmentId = buildRefundCreditAdjustmentId(refundId, plan.grantId)
    let transactionId: string | null = null

    if (plan.appliedQuantity > 0) {
      const txIds = buildRefundRevokeTransactionIds(refundId, plan.grantId)
      transactionId = txIds.id
      const grant = grants.find(row => row.id === plan.grantId)!
      const balanceBefore = grant.remainingQuantity!
      const balanceAfter = balanceBefore - plan.appliedQuantity
      const nextRemaining = balanceAfter
      const nextGrantStatus = nextRemaining === 0 ? 'revoked' as const : grant.status

      statements.push(
        database
          .update(entitlementGrants)
          .set({
            // A changed balance must abort the entire batch. A mere WHERE
            // predicate could update zero rows while the ledger still writes.
            remainingQuantity: sql`case
              when ${entitlementGrants.remainingQuantity} = ${balanceBefore}
              then ${nextRemaining}
              else -1
            end`,
            status: nextGrantStatus,
            updatedAt: now,
          })
          .where(eq(entitlementGrants.id, plan.grantId)),
      )

      statements.push(
        database.insert(entitlementTransactions).values({
          id: txIds.id,
          userId: order.userId,
          grantId: plan.grantId,
          transactionType: 'revoke',
          quantity: -plan.appliedQuantity,
          sourceType: 'refund',
          sourceId: refundId,
          balanceBefore,
          balanceAfter,
          idempotencyKey: txIds.idempotencyKey,
          createdAt: now,
        }).onConflictDoNothing(),
      )
    }

    statements.push(
      database.insert(billingRefundCreditAdjustments).values({
        id: adjustmentId,
        refundId,
        grantId: plan.grantId,
        targetQuantity: plan.targetQuantity,
        appliedQuantity: plan.appliedQuantity,
        shortfallQuantity: plan.shortfallQuantity,
        entitlementTransactionId: transactionId,
        createdAt: now,
        updatedAt: now,
      }).onConflictDoNothing(),
    )
  }

  // Dynamic batch: always at least guarded order update + refund insert.
  try {
    await database.batch(
      statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]],
    )
  }
  catch (error) {
    if (isRefundConcurrencyConflict(error)) {
      return { ok: false, errorCode: 'REFUND_CONCURRENT_MODIFICATION' }
    }
    throw error
  }

  // Post-write verification
  const refundRow = (await database
    .select()
    .from(billingRefunds)
    .where(eq(billingRefunds.id, refundId))
    .limit(1))[0]
  if (
    !refundRow
    || refundRow.amount !== refund.refundAmount
    || refundRow.status !== 'succeeded'
    || refundRow.orderId !== order.id
  ) {
    return { ok: false, errorCode: 'REFUND_RECORD_MISMATCH' }
  }

  const orderAfter = (await database
    .select()
    .from(billingOrders)
    .where(eq(billingOrders.id, order.id))
    .limit(1))[0]
  if (
    !orderAfter
    || orderAfter.providerPaidAmount !== paidBase
    || orderAfter.status !== nextStatus
    || orderAfter.refundVersion !== order.refundVersion + 1
  ) {
    return { ok: false, errorCode: 'ORDER_UPDATE_FAILED' }
  }

  for (const plan of plans) {
    const adjustment = (await database
      .select()
      .from(billingRefundCreditAdjustments)
      .where(
        and(
          eq(billingRefundCreditAdjustments.refundId, refundId),
          eq(billingRefundCreditAdjustments.grantId, plan.grantId),
        ),
      )
      .limit(1))[0]
    if (
      !adjustment
      || adjustment.targetQuantity !== plan.targetQuantity
      || adjustment.appliedQuantity !== plan.appliedQuantity
      || adjustment.shortfallQuantity !== plan.shortfallQuantity
    ) {
      return { ok: false, errorCode: 'REFUND_ADJUSTMENT_MISMATCH' }
    }

    if (plan.appliedQuantity > 0) {
      const txIds = buildRefundRevokeTransactionIds(refundId, plan.grantId)
      const tx = (await database
        .select()
        .from(entitlementTransactions)
        .where(eq(entitlementTransactions.idempotencyKey, txIds.idempotencyKey))
        .limit(1))[0]
      if (
        !tx
        || tx.transactionType !== 'revoke'
        || tx.quantity !== -plan.appliedQuantity
        || tx.sourceType !== 'refund'
        || tx.sourceId !== refundId
        || tx.balanceBefore !== plan.remainingQuantity
        || tx.balanceAfter !== plan.remainingQuantity - plan.appliedQuantity
      ) {
        return { ok: false, errorCode: 'ENTITLEMENT_TRANSACTION_MISMATCH' }
      }
    }
  }

  return { ok: true }
}

/**
 * Persist an opened dispute audit row only — no order/credit mutation.
 */
export async function applyDisputeCreated(
  database: Database,
  event: { dispute: CreemDisputeCreatedFacts },
  provider: BillingProvider = 'creem',
): Promise<{ ok: true } | { ok: false, errorCode: string }> {
  const { dispute } = event
  const order = await findOrderByProviderOrderId(database, dispute.providerOrderId, provider)
  if (!order) {
    return { ok: false, errorCode: 'ORDER_NOT_FOUND' }
  }

  if (
    dispute.currency
    && dispute.currency !== order.currency.toUpperCase()
  ) {
    return { ok: false, errorCode: 'ORDER_CURRENCY_MISMATCH' }
  }

  const disputeId = buildLocalDisputeId(provider, dispute.providerDisputeId)
  const now = new Date()

  await database
    .insert(billingDisputes)
    .values({
      id: disputeId,
      orderId: order.id,
      provider,
      providerDisputeId: dispute.providerDisputeId,
      providerTransactionId: dispute.providerTransactionId,
      status: 'opened',
      amount: dispute.amount,
      currency: dispute.currency,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()

  const row = (await database
    .select()
    .from(billingDisputes)
    .where(
      and(
        eq(billingDisputes.provider, provider),
        eq(billingDisputes.providerDisputeId, dispute.providerDisputeId),
      ),
    )
    .limit(1))[0]

  if (
    !row
    || row.orderId !== order.id
    || row.status !== 'opened'
  ) {
    return { ok: false, errorCode: 'DISPUTE_RECORD_MISMATCH' }
  }

  return { ok: true }
}
