import { installModule } from 'nuxt/kit'
import { removeDevOnlyPages } from './scripts/dev-pages.mjs'

const creemPaymentEnabled = process.env.NUXT_CREEM_PAYMENT_ENABLED === 'true'
export default defineNuxtConfig({
  compatibilityDate: '2026-07-24',
  devtools: { enabled: true },
  modules: [
    '@nuxt/eslint', '@nuxt/ui',
    async (_, nuxt) => {
      if (nuxt.options.dev) return
      await installModule('@clerk/nuxt', {
        signInUrl: '/login', signUpUrl: '/login',
        signInFallbackRedirectUrl: '/', signUpFallbackRedirectUrl: '/',
      })
      nuxt.options.runtimeConfig.public.clerkConfigured = true
    },
  ],
  build: { transpile: ['@clerk/nuxt'] },
  css: ['~/assets/css/main.css'],
  hooks: {
    // The design-system gallery lives at app/pages/dev and must not ship.
    'pages:extend'(pages) {
      if (process.env.NODE_ENV === 'production') removeDevOnlyPages(pages)
    },
  },
  // Nuxt externalizes shared/ in its SSR build. Keep those paths absolute
  // until Nitro bundles them from the project, outside Vite's cache directory.
  vite: { build: { rolldownOptions: { makeAbsoluteExternalsRelative: false } } },
  nitro: { preset: 'cloudflare-module' },
  runtimeConfig: {
    creemPaymentEnabled,
    wrangler: { configPath: './wrangler.jsonc', persistDir: './.wrangler/state/v3' },
    clerk: { secretKey: '' },
    public: {
      siteName: 'CodeToken Wrapped',
      siteUrl: process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : 'https://wrapped.codetoken.cloud',
      siteDescription: 'Discover your year in AI coding with CodeToken Wrapped.',
      // Enable once the owner API and personal report route ship together.
      reportLinksEnabled: process.env.NUXT_PUBLIC_REPORT_LINKS_ENABLED === 'true',
      clerkConfigured: false, creemPaymentEnabled,
      clerk: { publishableKey: '' },
    },
  },
  app: { head: { htmlAttrs: { lang: 'en' }, viewport: 'width=device-width, initial-scale=1' } },
  typescript: { strict: true, typeCheck: true },
  ui: { fonts: false, colorMode: false },
  // Keep the homepage and privacy dialog icons available in the static build.
  icon: {
    clientBundle: {
      icons: [
        'lucide:x', 'lucide:lock-keyhole', 'lucide:sparkles', 'lucide:arrow-up-right', 'lucide:chevron-down',
        'lucide:eye', 'lucide:heart', 'lucide:share-2', 'lucide:link-2-off', 'lucide:loader-circle', 'lucide:circle-alert', 'lucide:check',
        'lucide:shield-check', 'lucide:messages-square', 'lucide:file-code-2', 'lucide:key-round',
        'lucide:laptop', 'lucide:lock', 'lucide:chart-column',
      ],
    },
  },
})
