import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { effectScope, shallowRef } from 'vue'
import { useAccountDeletion } from '../app/composables/useAccountDeletion.ts'

function setup(t: TestContext, getToken = async () => 'synthetic') {
  const session = shallowRef<{ id: string, getToken: typeof getToken } | null>({ id: 'first', getToken })
  const deleted: string[] = []
  const scope = effectScope()
  t.after(() => scope.stop())
  const panel = scope.run(() => useAccountDeletion(session, id => { deleted.push(id) }))!
  return { ...panel, session, deleted }
}

test('account deletion requires a session, an open dialog and exact confirmation', async (t) => {
  const token = t.mock.fn(async () => 'synthetic')
  const panel = setup(t, token)
  panel.show()
  for (const value of ['', 'delete', 'Delete', 'DELETE ', ' DELETE', 'DELETE\n']) {
    panel.confirmation.value = value
    assert.equal(panel.canDelete.value, false)
    await panel.submit()
  }
  panel.confirmation.value = 'DELETE'
  assert.equal(panel.canDelete.value, true)
  panel.open.value = false
  await panel.submit()
  panel.show()
  assert.equal(panel.confirmation.value, '')
  panel.session.value = null
  panel.show()
  assert.equal(panel.open.value, false)
  assert.equal(token.mock.callCount(), 0)
})

test('switching sessions during token refresh cancels the pending submission', async (t) => {
  const pending = Promise.withResolvers<string>()
  const panel = setup(t, () => pending.promise)
  const request = t.mock.method(globalThis, 'fetch', () => { throw new Error() })
  panel.show()
  panel.confirmation.value = 'DELETE'
  const first = panel.submit()
  assert.equal(panel.busy.value, true)
  panel.session.value = { id: 'second', getToken: async () => 'other' }
  pending.resolve('synthetic')
  await first
  assert.equal(request.mock.callCount(), 0)
  assert.equal(panel.open.value, false)
  assert.equal(panel.confirmation.value, '')
  assert.deepEqual(panel.deleted, [])
})

test('only confirmed completion signs out the initiating session, with no concurrent requests or cookie fallback', async (t) => {
  const panel = setup(t)
  const pending = Promise.withResolvers<Response>()
  const request = t.mock.method(globalThis, 'fetch', () => pending.promise)
  panel.show()
  panel.confirmation.value = 'DELETE'
  const first = panel.submit()
  await panel.submit()
  assert.equal(request.mock.callCount(), 1)
  assert.equal(panel.canDelete.value, false)
  const [url, init] = request.mock.calls[0]!.arguments
  assert.equal(url, '/api/account')
  assert.equal(init?.method, 'DELETE')
  assert.equal(init?.credentials, 'omit')
  assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer synthetic')
  assert.deepEqual(JSON.parse(String(init?.body)), { confirmation: 'DELETE' })
  pending.resolve(Response.json({ success: true, data: { status: 'deleted' } }))
  await first
  assert.equal(panel.open.value, false)
  assert.equal(panel.confirmation.value, '')
  assert.deepEqual(panel.deleted, ['first'])
})

test('declined, pending, malformed, and interrupted responses permit explicit retry without claiming success', async (t) => {
  const panel = setup(t)
  const responses = [
    Response.json({ success: false, code: 'REVERIFICATION_REQUIRED' }, { status: 403 }),
    Response.json({ success: false, code: 'DELETION_PENDING' }, { status: 503 }),
    Response.json({ success: true, data: { status: 'deleted' } }, { status: 202 }),
    Response.json({ success: true, data: { status: 'deleting' } }),
    new Response('bad response'),
  ]
  t.mock.method(globalThis, 'fetch', async () => {
    const response = responses.shift()
    if (!response) throw new Error('private details')
    return response
  })
  panel.show()
  panel.confirmation.value = 'DELETE'
  for (const message of [/verify/, /automatically/, /try again/, /try again/, /try again/, /try again/]) {
    await panel.submit()
    assert.match(panel.error.value, message)
    assert.equal(panel.canDelete.value, true)
    assert.deepEqual(panel.deleted, [])
  }
})
