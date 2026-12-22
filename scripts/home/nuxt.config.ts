import { fileURLToPath } from 'node:url'
import { featuredReportUrl } from '../../app/constants/featured-report'
import project from '../../nuxt.config'

// This Nuxt root has no server routes or application credentials. Reuse the
// source pages and the shared design system without enabling the SaaS modules.
const { siteName, siteDescription, siteUrl } = project.runtimeConfig?.public ?? {}
const icons = project.icon && project.icon.clientBundle?.icons

export default defineNuxtConfig({
  compatibilityDate: project.compatibilityDate,
  srcDir: '../../app',
  dir: { public: '../../public' },
  modules: ['@nuxt/ui'],
  css: project.css,
  ui: project.ui,
  icon: {
    fallbackToApi: false,
    clientBundle: {
      icons: [...(icons || []), 'lucide:external-link', 'lucide:download', 'lucide:rotate-ccw'],
    },
  },
  app: project.app,
  runtimeConfig: { public: { siteName, siteDescription, siteUrl } },
  hooks: {
    'app:resolve'(app) {
      app.mainComponent = fileURLToPath(new URL('./app.vue', import.meta.url))
      if (!app.layouts.wrapped) throw new Error('Missing Wrapped layout')
      app.layouts = { wrapped: app.layouts.wrapped }
    },
    'pages:extend'(pages) {
      const included = pages.filter(page => page.path === '/' || page.name === 'report-year')
      pages.splice(0, pages.length, ...included)
    },
  },
  nitro: {
    prerender: { routes: ['/', featuredReportUrl], crawlLinks: false, failOnError: true },
  },
})
