import { analyticsConsentKey, privacySignal, readAnalyticsConsent } from '~/utils/analytics/consent'
import { connectAnalytics, track } from '~/utils/analytics/events'
import { eligible, pageFields, referrer } from '~/utils/analytics/pages'

type TagWindow = Window & { dataLayer?: unknown[] }

export default defineNuxtPlugin((app) => {
  if (/^\/admin(\/|$)/i.test(location.pathname)) return
  // A report can open in a new tab without mounting the homepage controls.
  const consent = useState<boolean | null>(analyticsConsentKey, () => null)
  const restore = () => { consent.value = readAnalyticsConsent() }
  restore()
  window.addEventListener('storage', (event) => {
    if (event.key === analyticsConsentKey || event.key === null) restore()
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restore()
  })

  const { gaMeasurementId: id, gaDebug, gaAppVersion } = useRuntimeConfig().public
  const debug = String(gaDebug) === 'true'
  const local = import.meta.dev || import.meta.test || navigator.webdriver || location.hostname !== 'wrapped.codetoken.cloud'
  if (!eligible(id, debug, local, navigator.userAgent)) return
  const owner = useState<string | null | undefined>('wrapped-prompt-owner')
  const { isOpen } = useLoginModal()
  const reports = useState('wrapped-reports-open', () => false)
  const router = useRouter()
  const error = useError()
  const target = window as TagWindow
  const disabled = `ga-disable-${id}` as const
  if (Reflect.get(target, disabled) === true) return
  const version = /^\d{1,4}(\.\d{1,4}){1,2}$/.test(gaAppVersion) ? String(gaAppVersion) : undefined
  const permitted = () => consent.value === true && !privacySignal()
  const visible = () => !document.hidden && !('prerendering' in document && document.prerendering)
  let mounted = false
  let active = false
  let failed = false
  let script: HTMLScriptElement | undefined
  let previous = ''
  let last = ''
  let page: ReturnType<typeof pageFields> | undefined
  let auth: 'anonymous' | 'signed_in' | undefined
  const authKey = 'wrapped:ga:auth'

  function tag(..._args: unknown[]) {
    if (!active || !permitted()) return
    // gtag.js reads Arguments objects, not arrays.
    // eslint-disable-next-line prefer-rest-params
    target.dataLayer!.push(arguments)
  }

  function emit(name: string, params: object = {}) {
    if (!page || !active) return
    tag('event', name, {
      ...page, ...(auth && { auth_state: auth }), ...params,
      ...(version && { app_version: version }), send_to: id,
    })
  }

  function navigation() {
    if (!active || !visible()) return
    try {
      const url = new URL(location.href)
      if (/^\/(admin|api|_nuxt|dev|og)(\/|$)|\.(png|webp|jpg|svg|json)$/i.test(url.pathname)) {
        page = undefined
        last = ''
        return
      }
      const route = router.currentRoute.value
      const publicData = app.payload.data['shared:' + route.params.year] as { status?: number } | undefined
      const next = pageFields(url, previous, error.value?.statusCode === 404 || publicData?.status === 404)
      // Public route setup resolves its authorized projection asynchronously.
      if (next.page_type === 'public_report' && !publicData) return
      // Only use the raw route locally to distinguish two reports with the same projection.
      const key = JSON.stringify([next.page_type, route.path, route.query.task, route.query.version])
      if (key === last) return
      last = key
      page = next
      previous = next.page_location
      // Override defaults for automatic events too. Never read the dynamic head.
      tag('set', {
        page_location: next.page_location, page_title: next.page_title,
        page_referrer: next.page_referrer, page_path: next.page_path,
      })
      emit('page_view')
    }
    catch { /* A blocked tag must not break navigation. */ }
  }

  function account() {
    if (!active || owner.value === undefined || !permitted()) return
    const current = owner.value ? 'signed_in' : 'anonymous'
    let prior = auth
    auth = current
    try {
      const stored = sessionStorage.getItem(authKey)
      // Only an explicit, recent sign-in attempt may bridge a redirect.
      // An existing session on first hydration is just our baseline.
      if (!prior && stored === 'signed_in') prior = 'signed_in'
      if (!prior && Number(stored) > Date.now()) prior = 'anonymous'
      if (current === 'signed_in') sessionStorage.setItem(authKey, current)
      else if (stored === 'signed_in' || Number(stored) <= Date.now()) sessionStorage.removeItem(authKey)
    }
    catch { /* Popup sign-in still works without storage. */ }
    if (prior && prior !== current) track(current === 'signed_in' ? 'login' : 'logout', { auth_state: current })
  }

  function stop() {
    active = false
    connectAnalytics()
    auth = undefined
    page = undefined
    last = previous = ''
    try { Reflect.set(target, disabled, true) }
    catch { /* The tag may be blocked. */ }
    try { sessionStorage.removeItem(authKey) }
    catch { /* Storage may be unavailable. */ }
  }

  function sync() {
    if (!mounted || failed) return
    if (!permitted()) {
      if (active) stop()
      return
    }
    if (!visible()) return
    try {
      if (!active) {
        Reflect.set(target, disabled, false)
        active = true
        previous = referrer(document.referrer, location.origin)
        if (!script) {
          target.dataLayer ??= []
          tag('consent', 'default', {
            analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
          })
          // The Google tag can emit a page_view on 'js', before it processes 'config'.
          tag('set', { send_page_view: false })
          tag('js', new Date())
          const initial = pageFields(new URL(location.href), previous)
          tag('set', { page_location: initial.page_location, page_title: initial.page_title, page_referrer: previous })
          tag('config', id, {
            send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
            cookie_domain: 'none', ...(debug && { debug_mode: true }),
          })
          script = document.createElement('script')
          script.async = true
          script.referrerPolicy = 'no-referrer'
          script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id
          script.onerror = () => { failed = true; stop() }
          document.head.append(script)
        }
        connectAnalytics(emit)
      }
      navigation()
      account()
    }
    catch { failed = true; stop() }
  }

  watch(consent, sync, { flush: 'sync' })
  watch(owner, account)
  watch(isOpen, (open) => {
    if (!active || !open || router.currentRoute.value.path !== '/') return
    track('sign_in_click', { entry_point: 'homepage' })
    try { sessionStorage.setItem(authKey, String(Date.now() + 600000)) }
    catch { /* Same-document transitions still work. */ }
  })
  watch(reports, (open) => {
    if (open) track('open_report_management', { entry_point: 'homepage' })
  })
  app.hook('app:mounted', () => {
    mounted = true
    sync()
    document.addEventListener('visibilitychange', sync)
    document.addEventListener('prerenderingchange', sync)
    window.addEventListener('pageshow', (event) => {
      // Shared reports already reload on restoration to verify access.
      if (!event.persisted || page?.page_type === 'public_report') return
      last = ''
      sync()
    })
  })
  app.hook('page:finish', navigation)
  router.afterEach((to, from, failure) => {
    if (!failure && to.path === from.path) navigation()
  })
})
