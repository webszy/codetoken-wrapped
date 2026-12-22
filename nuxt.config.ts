import { removeDevOnlyPages } from './scripts/dev-pages.mjs'

const clerkConfigured = Boolean(process.env.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() && process.env.NUXT_CLERK_SECRET_KEY?.trim())
const creemPaymentEnabled = process.env.NUXT_CREEM_PAYMENT_ENABLED === 'true'
export default defineNuxtConfig({
  compatibilityDate: '2026-07-24',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint', '@nuxt/ui', ...(clerkConfigured ? ['@clerk/nuxt'] : [])],
  build: { transpile: ['@clerk/nuxt'] },
  css: ['~/assets/css/main.css'],
  hooks: {
    // The design-system gallery lives at app/pages/dev and must not ship.
    'pages:extend'(pages) {
      if (process.env.NODE_ENV === 'production') removeDevOnlyPages(pages)
    },
  },
  nitro: { preset: 'cloudflare-module' },
  runtimeConfig: {
    creemPaymentEnabled,
    wrangler: { configPath: './wrangler.jsonc', persistDir: './.wrangler/state/v3' },
    clerk: { secretKey: '' },
    public: {
      siteName: 'CodeToken Wrapped',
      siteUrl: process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : 'https://wrapped.codetoken.cloud',
      siteDescription: 'Discover your year in AI coding with CodeToken Wrapped.',
      clerkConfigured, creemPaymentEnabled,
      clerk: { publishableKey: '', signInUrl: '/login', signUpUrl: '/login', signInFallbackRedirectUrl: '/', signUpFallbackRedirectUrl: '/' },
    },
  },
  app: { head: { htmlAttrs: { lang: 'en' }, viewport: 'width=device-width, initial-scale=1' } },
  typescript: { strict: true, typeCheck: true },
  ui: { fonts: false, colorMode: false },
  // Keep the homepage and privacy dialog icons available in the static build.
  icon: {
    clientBundle: {
      icons: [
        'lucide:lock-keyhole', 'lucide:sparkles',
        'lucide:shield-check', 'lucide:messages-square', 'lucide:file-code-2', 'lucide:key-round',
      ],
    },
  },
})
