import { fileURLToPath } from 'node:url'
import { addServerHandler, installModule } from 'nuxt/kit'
import { sharePattern } from '../../shared/wrapped/sharing'
import { reportYear } from '../../app/constants/prompt'
import { featuredReport } from '../../app/constants/featured-report'
import project from '../../nuxt.config'

// Use the Wrapped pages without importing the starter's billing, D1 or API routes.
const { gaMeasurementId, gaDebug, gaAppVersion, siteName, siteDescription, siteUrl } = project.runtimeConfig?.public ?? {}
const icons = project.icon && project.icon.clientBundle?.icons

export default defineNuxtConfig({
  compatibilityDate: project.compatibilityDate,
  srcDir: '../../app',
  dir: { public: '../../public' },
  modules: [
    '@nuxt/ui',
    async (_, nuxt) => {
      const operator = { middleware: true, handler: fileURLToPath(new URL('./server/operator.ts', import.meta.url)) }
      if (nuxt.options.dev) {
        addServerHandler(operator)
        return
      }
      await installModule('@clerk/nuxt', {
        skipServerMiddleware: true,
        signInForceRedirectUrl: '/',
        signUpForceRedirectUrl: '/',
        afterSignOutUrl: '/',
        localization: {
          signIn: { start: { titleCombined: 'Sign in to CodeToken Wrapped' } },
          socialButtonsBlockButton: 'Continue with {{provider|titleize}}',
          socialButtonsBlockButtonManyInView: 'Continue with {{provider|titleize}}',
        },
        appearance: {
          layout: { socialButtonsVariant: 'block' },
          variables: {
            colorPrimary: '#818cf8',
            colorPrimaryForeground: '#080812',
            colorBackground: '#101125',
            colorForeground: '#f8faff',
            colorMutedForeground: '#bdc2dc',
            colorNeutral: '#e0e7ff',
            colorInput: '#191b35',
            colorInputForeground: '#f8faff',
            borderRadius: '0.9rem',
          },
          elements: {
            cardBox: { border: '1px solid #818cf84d', boxShadow: '0 24px 90px #06062299' },
            socialButtons: { display: 'flex', flexDirection: 'column', gap: '0.75rem' },
            socialButtonsBlockButton: { width: '100%', minHeight: '42px', background: '#312e81', color: '#fff' },
          },
        },
      })
      addServerHandler({
        middleware: true,
        handler: fileURLToPath(new URL('./server/auth.ts', import.meta.url)),
      })
      addServerHandler(operator)
    },
  ],
  build: { transpile: ['@clerk/nuxt'] },
  css: project.css,
  ui: project.ui,
  icon: {
    provider: 'none',
    fallbackToApi: false,
    clientBundle: {
      icons: [
        ...(icons || []), 'lucide:external-link', 'lucide:download', 'lucide:rotate-ccw',
        'lucide:mail-open', 'lucide:play', 'lucide:pause', 'lucide:arrow-right', 'lucide:copy', 'lucide:trash-2',
      ],
    },
  },
  app: project.app,
  runtimeConfig: {
    clerk: { secretKey: '' },
    public: { gaMeasurementId, gaDebug, gaAppVersion, siteName, siteDescription, siteUrl, clerk: { publishableKey: '' } },
  },
  hooks: {
    'app:resolve'(app) {
      app.mainComponent = fileURLToPath(new URL('./app.vue', import.meta.url))
      if (!app.layouts.wrapped) throw new Error('Missing Wrapped layout')
      app.layouts = { wrapped: app.layouts.wrapped }
    },
    'pages:extend'(pages) {
      const included = pages.filter(page => ['/', '/privacy', '/terms'].includes(page.path) || page.name === 'report-year')
      // The identifier pattern excludes years and the named snapshot.
      const report = included.find(page => page.name === 'report-year')
      if (!report) throw new Error('Missing Wrapped report page')
      const reportPaths = [reportYear, featuredReport?.slug, sharePattern].filter(Boolean).join('|')
      report.path = `/report/:year(${reportPaths})`
      pages.splice(0, pages.length, ...included)
      pages.push({
        name: 'operator-stats', path: '/admin/stats',
        file: fileURLToPath(new URL('../../app/operator/OperatorStatsPage.vue', import.meta.url)),
        meta: { layout: false },
      })
    },
  },
  nitro: {
    preset: 'cloudflare-module',
    experimental: { wasm: true },
    wasm: { esmImport: true },
    // Only the root wrangler.jsonc defines the deployed Worker.
    cloudflare: { nodeCompat: true, deployConfig: false },
    // Serve HTML through SSR. Only public assets are static.
  },
})
