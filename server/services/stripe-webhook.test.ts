import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { afterEach, beforeEach, it } from 'node:test'
import { drizzle } from 'drizzle-orm/sqlite-proxy'
import type { Database } from '../database/client'
import { receiveStripeWebhook } from './stripe-webhook.ts'

const env = { STRIPE_SECRET_KEY: 'sk_test_fixture', STRIPE_WEBHOOK_SECRET: 'whsec_fixture', APP_ENVIRONMENT: 'development' }
const session = { object: 'checkout.session', id: 'cs_test_fixture', mode: 'payment', payment_status: 'paid',
  amount_total: 499, currency: 'usd', payment_intent: 'pi_fixture', client_reference_id: 'order_1' }
let sqlite: DatabaseSync
let db: Database

function seedOrder(orderId: string, provider: string) {
  sqlite.prepare(`INSERT INTO billing_orders (id, user_id, product_id, price_id, status, amount, currency,
    product_name_snapshot, price_code_snapshot, entitlement_snapshot, provider, provider_checkout_id, created_at, updated_at)
    VALUES (?, 'user_1', 'product_credit_pack_5', 'price_credit_pack_5_usd', 'pending', 499, 'USD', '5 Credits',
    'credit_pack_5_usd', ?, ?, ?, 1, 1)`).run(orderId, JSON.stringify([{ entitlement_key: 'credits', entitlement_type: 'consumable',
    quantity: 5, grant_cadence: 'purchase', expiration_policy: 'fixed_duration', duration_days: 365 }]), provider, session.id)
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync('drizzle/0000_fast_magdalene.sql', 'utf8'))
  sqlite.exec(readFileSync('database/catalog.sql', 'utf8'))
  sqlite.exec("INSERT INTO users (id, clerk_user_id, created_at, updated_at, last_seen_at) VALUES ('user_1','clerk_1',1,1,1)")
  seedOrder('creem_1', 'creem')
  sqlite.exec('BEGIN')
  sqlite.exec(readFileSync('drizzle/0001_stripe_webhooks.sql', 'utf8'))
  sqlite.exec('COMMIT')
  assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), [])
  const query = (sql: string, params: SQLInputValue[]) => {
    const statement = sqlite.prepare(sql)
    statement.setReturnArrays(true)
    return { rows: statement.all(...params) }
  }
  db = drizzle(async (sql, params) => query(sql, params), async (queries) => {
    sqlite.exec('BEGIN')
    try {
      const results = queries.map(({ sql, params }) => query(sql, params))
      sqlite.exec('COMMIT')
      return results
    }
    catch (error) { sqlite.exec('ROLLBACK'); throw error }
  }) as unknown as Database
})
afterEach(() => sqlite.close())

function deliver(id: string, type: string, object: object, options: { signature?: string, age?: number, live?: boolean } = {}) {
  const timestamp = Math.floor(Date.now() / 1000) - (options.age ?? 0)
  const raw = JSON.stringify({ object: 'event', id, type, created: timestamp, livemode: options.live ?? false, data: { object } })
  const mac = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${raw}`).digest('hex')
  return receiveStripeWebhook(raw, options.signature ?? `t=${timestamp},v1=${mac}`, env, () => db)
}

it('rejects wrong signatures, stale signatures and wrong modes before writing a receipt', async () => {
  for (const options of [{ signature: 'invalid' }, { age: 600 }, { live: true }]) {
    assert.equal(await deliver('evt_invalid', 'checkout.session.completed', session, options), 400)
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM billing_webhook_events').get()?.n, 0)
})

it('retries an unlinked payment, isolates providers and grants only once across event IDs', async () => {
  assert.equal(await deliver('evt_paid', 'checkout.session.completed', session), 500)
  seedOrder('order_1', 'stripe')
  for (const [id, type] of [['evt_paid', 'checkout.session.completed'], ['evt_paid', 'checkout.session.completed'],
    ['evt_async', 'checkout.session.async_payment_succeeded']] as const) {
    assert.equal(await deliver(id, type, session), 200)
  }
  assert.equal(sqlite.prepare("SELECT status FROM billing_orders WHERE id='creem_1'").get()?.status, 'pending')
  assert.equal(sqlite.prepare("SELECT provider_order_id FROM billing_orders WHERE id='order_1'").get()?.provider_order_id, 'pi_fixture')
  assert.equal(sqlite.prepare('SELECT sum(quantity) AS n FROM entitlement_transactions').get()?.n, 5)
  assert.equal(sqlite.prepare("SELECT attempt_count FROM billing_webhook_events WHERE provider_event_id='evt_paid'").get()?.attempt_count, 2)
})

it('keeps unpaid sessions pending and rejects mismatched settlement facts', async () => {
  seedOrder('order_1', 'stripe')
  assert.equal(await deliver('evt_wait', 'checkout.session.completed', { ...session, payment_status: 'unpaid' }), 200)
  for (const [index, changes] of [{ amount_total: 500 }, { currency: 'eur' }, { client_reference_id: 'other' }].entries()) {
    assert.equal(await deliver(`evt_bad_${index}`, 'checkout.session.completed', { ...session, ...changes }), 500)
  }
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM entitlement_grants').get()?.n, 0)
  assert.equal(await deliver('evt_expired', 'checkout.session.expired', { ...session, payment_status: 'unpaid' }), 200)
  assert.equal(sqlite.prepare("SELECT status FROM billing_orders WHERE id='order_1'").get()?.status, 'expired')
})

it('reconciles overlapping refund notifications and audits a dispute against the paid order', async (t) => {
  seedOrder('order_1', 'stripe')
  assert.equal(await deliver('evt_paid', 'checkout.session.completed', session), 200)
  const charge = { object: 'charge', id: 'ch_fixture', paid: true, amount_captured: 499, currency: 'usd', payment_intent: 'pi_fixture', livemode: false }
  const refund = { object: 'refund', id: 're_fixture', amount: 250, currency: 'usd', charge: charge.id, payment_intent: 'pi_fixture', status: 'succeeded', reason: null }
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const path = new URL(url).pathname
    if (path === '/v1/charges/ch_fixture') return Response.json(charge)
    if (path === '/v1/refunds') return Response.json({ object: 'list', data: [refund], has_more: false })
    throw new Error('UNEXPECTED_STRIPE_REQUEST')
  })
  assert.equal(await deliver('evt_refund', 'refund.updated', refund), 200)
  assert.equal(await deliver('evt_charge', 'charge.refunded', charge), 200)
  assert.equal(await deliver('evt_dispute', 'charge.dispute.created', { id: 'dp_fixture', charge: charge.id,
    payment_intent: 'pi_fixture', currency: 'usd', amount: 499 }), 200)
  assert.equal(sqlite.prepare('SELECT sum(quantity) AS n FROM entitlement_transactions').get()?.n, 3)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM billing_refunds').get()?.n, 1)
  assert.equal(sqlite.prepare('SELECT status FROM billing_disputes').get()?.status, 'opened')
})

it('leaves a concurrent attempt alone and reclaims an abandoned one', async () => {
  seedOrder('order_1', 'stripe')
  sqlite.prepare(`INSERT INTO billing_webhook_events (id, provider, provider_event_id, event_type, status,
    payload_hash, attempt_count, created_at, updated_at) VALUES ('receipt','stripe','evt_busy',
    'checkout.session.completed','processing','fixture',1,unixepoch(),unixepoch())`).run()
  assert.equal(await deliver('evt_busy', 'checkout.session.completed', session), 500)
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM entitlement_grants').get()?.n, 0)
  sqlite.exec("UPDATE billing_webhook_events SET updated_at = unixepoch() - 600 WHERE id = 'receipt'")
  assert.equal(await deliver('evt_busy', 'checkout.session.completed', session), 200)
  assert.equal(sqlite.prepare("SELECT attempt_count FROM billing_webhook_events WHERE id = 'receipt'").get()?.attempt_count, 2)
})
