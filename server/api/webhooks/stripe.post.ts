import { getDatabase } from '../../database/client'
import { receiveStripeWebhook } from '../../services/stripe-webhook'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'no-store')
  const status = await receiveStripeWebhook(
    await readRawBody(event) ?? '', getHeader(event, 'stripe-signature'),
    event.context.cloudflare?.env ?? {}, () => getDatabase(event),
  )
  setResponseStatus(event, status)
  return { received: status === 200 }
})
