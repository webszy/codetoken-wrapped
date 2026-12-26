// Optional browser test. Run against a local Wrapped Worker build with Playwright
// and Chromium installed. Never send an account request or load a live Clerk client.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const origin = process.argv[2] ?? 'http://127.0.0.1:8787'
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })

// Keep the real Nuxt plugin, Vue UserButton registration and icon portal.
// Substitute the remote Clerk renderer at its mountUserButton boundary.
function syntheticClient() {
  const signedIn = !sessionStorage.getItem('test:signed-out')
  const user = signedIn ? { id: 'user_synthetic' } : null
  const session = signedIn ? { id: 'session_synthetic', user, status: 'active', getToken: async () => 'synthetic' } : null
  window.__internal_ClerkUICtor = class {}
  window.Clerk = {
    loaded: true, isSignedIn: signedIn, user, session,
    load() {},
    addListener(fn) { fn({ user, session }) },
    signOut(callback, options) {
      sessionStorage.setItem('test:signed-out', options.sessionId)
      callback()
    },
    mountUserButton(node, { customMenuItems }) {
      const avatar = document.createElement('button')
      avatar.innerText = 'Avatar'
      avatar.style.color = 'white'
      node.append(avatar)
      const menu = document.createElement('div')
      menu.id = 'test-menu'
      menu.hidden = true
      menu.style.cssText = 'position: fixed; top: 80px; right: 8px; z-index: 100'
      document.body.append(menu)
      avatar.onclick = () => { menu.hidden = !menu.hidden }
      for (const item of customMenuItems) {
        const action = document.createElement('button')
        action.style.display = 'block'
        action.innerText = item.label
        action.onclick = () => {
          menu.hidden = true
          item.onClick?.()
        }
        menu.append(action)
        if (item.mountIcon) {
          const icon = document.createElement('span')
          action.append(icon)
          item.mountIcon(icon)
        }
      }
    },
  }
}

async function exercise(width, height) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(8000)
  const requests = []
  const pending = Promise.withResolvers()
  await page.addInitScript(syntheticClient)
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/api/account') {
      requests.push(request)
      if (requests.length === 1) {
        await pending.promise
        return route.fulfill({ status: 503, json: { success: false, data: null, code: 'DELETION_PENDING' } })
      }
      return route.fulfill({ json: { success: true, data: { status: 'deleted' } } })
    }
    if (url.pathname.startsWith('/api/') || request.method() !== 'GET') return route.abort()
    return route.continue()
  })
  await page.goto(origin)
  const avatar = page.getByRole('button', { name: 'Avatar' })
  const action = page.locator('#test-menu').getByText('Delete Account')
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' })
  const input = dialog.getByLabel('Type DELETE to confirm.')
  const cancel = dialog.getByRole('button', { name: 'Cancel' })
  const submit = dialog.getByRole('button', { name: 'Delete Account' })
  await avatar.click()
  assert.deepEqual(await page.locator('#test-menu button').allTextContents(), ['manageAccount', 'signOut', 'Delete Account'])
  await action.locator('.wrapped-delete-icon').waitFor()
  assert.ok(await action.evaluate(element => {
    const style = getComputedStyle(element)
    const reference = document.createElement('span')
    reference.style.color = 'var(--ui-color-error-400)'
    document.body.append(reference)
    return style.borderTopWidth === '1px' && style.color === getComputedStyle(reference).color
  }))
  await action.click()
  await dialog.getByText('This will permanently delete your account, annual reports, and all shared links. This action cannot be undone.').waitFor()
  const box = await dialog.boundingBox()
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height)
  assert.ok(Math.abs(box.y + box.height / 2 - height / 2) < 2)
  for (const bad of ['', 'delete', ' DELETE', 'DELETE ']) {
    await input.fill(bad)
    assert.ok(await submit.isDisabled())
  }
  await input.fill('DELETE')
  assert.ok(await submit.isEnabled())
  await cancel.click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(requests.length, 0)
  await avatar.click()
  await action.click()
  assert.equal(await input.inputValue(), '')
  await input.fill('DELETE')
  await page.evaluate(() => sessionStorage.setItem('wrapped:ga:auth', 'signed_in'))
  await Promise.all([page.waitForRequest(origin + '/api/account'), submit.click()])
  assert.ok(await submit.isDisabled() && await cancel.isDisabled() && await input.isDisabled())
  await page.keyboard.press('Escape')
  assert.ok(await dialog.isVisible())
  pending.resolve()
  await dialog.getByRole('alert').getByText(/continue automatically/).waitFor()
  assert.equal(requests.length, 1)
  await submit.click()
  await page.getByText('Your account has been deleted.', { exact: true }).first().waitFor({ state: 'attached' })
  assert.equal(page.url(), origin + '/')
  assert.equal(await page.evaluate(() => sessionStorage.getItem('test:signed-out')), 'session_synthetic')
  assert.equal(await page.evaluate(() => sessionStorage.getItem('wrapped:ga:auth')), null)
  assert.equal(await avatar.count(), 0)
  assert.equal(requests.length, 2)
  for (const request of requests) {
    assert.equal(request.method(), 'DELETE')
    assert.deepEqual(request.postDataJSON(), { confirmation: 'DELETE' })
    assert.equal(request.headers().authorization, 'Bearer synthetic')
  }
  assert.deepEqual(errors, [])
  await page.close()
  console.log('Account deletion UI passed at', width, height)
}

try {
  await exercise(1440, 900)
  await exercise(375, 812)
  await exercise(320, 568)
}
finally {
  await browser.close()
}
