export const analyticsConsentKey = 'wrapped-analytics-consent'

export function privacySignal() {
  return navigator.doNotTrack === '1' || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl === true)
}

// A missing or unreadable preference is undecided. Only a deliberate opt-in loads GA.
export function readAnalyticsConsent(): boolean | null {
  try {
    const value = localStorage.getItem(analyticsConsentKey)
    if (value === 'allow') return true
    if (value === 'decline') return false
  }
  catch { /* Storage may be disabled. */ }
  return null
}

export function saveAnalyticsConsent(allowed: boolean, id: string) {
  try {
    localStorage.setItem(analyticsConsentKey, allowed ? 'allow' : 'decline')
  }
  catch { /* The choice still applies to this page. */ }

  if (allowed || !/^G-[A-Z0-9]{4,20}$/.test(id)) return
  // The tag uses host-only cookies. Leave sign-in and report cookies alone.
  try {
    for (const name of ['_ga', '_ga_' + id.slice(2)]) {
      document.cookie = name + '=; Path=/; Max-Age=0; SameSite=Lax'
    }
  }
  catch { /* Cookies may be blocked too. */ }
}
