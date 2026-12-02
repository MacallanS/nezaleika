import { existsSync, readFileSync, statSync } from 'fs'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const vendoredBibliRoot = resolve(__dirname, './bibli')
const monorepoBibliRoot = resolve(__dirname, '../../bibli')
const nodeBibliRoot = resolve(__dirname, './node_modules/bibli')
const bibliAlias = existsSync(resolve(vendoredBibliRoot, 'shared/theme/theme.css'))
  ? vendoredBibliRoot
  : process.env.NUXT_BIBLI_LOCAL === '1' && existsSync(resolve(monorepoBibliRoot, 'package.json'))
    ? monorepoBibliRoot
    : nodeBibliRoot

const apiTarget = (process.env.NUXT_DEV_API_PROXY_TARGET || 'http://127.0.0.1:8000').replace(/\/$/, '')
const useDevApiProxy = process.env.NODE_ENV !== 'production'
const appBase = process.env.NUXT_APP_BASE_URL || '/'
const basePath = appBase.endsWith('/') ? appBase : `${appBase}/`

function readAppBuildId(): string {
  const buildIdPath = resolve(__dirname, 'public/app-build-id.txt')
  if (existsSync(buildIdPath)) {
    return readFileSync(buildIdPath, 'utf-8').trim() || 'dev'
  }
  return 'dev'
}
const APP_BUILD_ID = readAppBuildId()

function tryResolveBibli(base: string, path: string): string | null {
  const fullPath = resolve(base, path)
  if (existsSync(fullPath)) {
    try {
      if (statSync(fullPath).isDirectory()) {
        const indexPath = resolve(fullPath, 'index.ts')
        if (existsSync(indexPath)) return indexPath
        return fullPath
      }
    } catch {
      /* ignore */
    }
    return fullPath
  }
  for (const ext of ['/index.ts', '.ts', '/index.vue', '.vue', '.css']) {
    const withExt = fullPath + ext
    if (existsSync(withExt)) return withExt
  }
  return null
}

export default defineNuxtConfig({
  ssr: false,
  app: {
    baseURL: appBase,
    buildAssetsDir: '_nuxt/',
    head: {
      title: 'Незалейка',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content' },
        { name: 'theme-color', content: '#f4f6f5' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
        { name: 'apple-mobile-web-app-title', content: 'Незалейка' },
      ],
      link: [
        { rel: 'icon', href: `${basePath}icons/icon-192.png`, type: 'image/png', sizes: '192x192' },
        { rel: 'apple-touch-icon', href: `${basePath}icons/apple-touch.png` },
        { rel: 'manifest', href: `${basePath}manifest.webmanifest` },
        { rel: 'dns-prefetch', href: 'https://nezaleika.duckdns.org' },
        { rel: 'preconnect', href: 'https://nezaleika.duckdns.org', crossorigin: '' },
      ],
    },
  },
  spaLoadingTemplate: 'spa-loading-template.html',
  compatibilityDate: '2025-01-01',
  devtools: { enabled: false },
  modules: ['@pinia/nuxt', '@vite-pwa/nuxt'],
  css: [
    '@fontsource/manrope/400.css',
    '@fontsource/manrope/600.css',
    '@fontsource/manrope/700.css',
    'bibli/shared/tokens/index.css',
    'bibli/shared/theme/theme.css',
    'bibli/widgets/Layout/rr/app-mobile-tab-bar-rr.css',
    'bibli/widgets/Layout/rr/app-page-layout-rr.css',
    'bibli/widgets/Layout/rr/app-shell-rr.css',
    'bibli/widgets/Layout/rr/app-navigation-rr.css',
    'bibli/widgets/Layout/rr/app-page-header-rr.css',
    '~/assets/css/shell.scss',
    '~/assets/css/main.scss',
  ],
  pinia: {
    storesDirs: ['./stores/**'],
  },
  runtimeConfig: {
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE ?? (useDevApiProxy ? '' : apiTarget),
      appBuildId: APP_BUILD_ID,
    },
  },
  alias: {
    bibli: bibliAlias,
    shared: resolve(bibliAlias, 'shared'),
    '@/shared': resolve(bibliAlias, 'shared'),
  },
  build: {
    transpile: ['bibli'],
  },
  vite: {
    optimizeDeps: { exclude: ['bibli'] },
    resolve: {
      dedupe: ['vue', 'vue-router'],
      alias: {
        bibli: bibliAlias,
        shared: resolve(bibliAlias, 'shared'),
        '@/shared': resolve(bibliAlias, 'shared'),
      },
    },
    server: {
      fs: { strict: false, allow: [__dirname, bibliAlias] },
      proxy: useDevApiProxy
        ? {
            '/api': { target: apiTarget, changeOrigin: true },
            '/media': { target: apiTarget, changeOrigin: true },
          }
        : undefined,
    },
    plugins: [
      {
        name: 'resolve-bibli-paths',
        enforce: 'pre',
        resolveId(id: string) {
          if (id === '@/shared/ui' || id.startsWith('@/shared/')) {
            const bibliPath = id.slice(2)
            const resolved = tryResolveBibli(bibliAlias, bibliPath)
            if (resolved) return { id: resolved, external: false }
          }
          if (id === 'shared/ui' || id.startsWith('shared/')) {
            const resolved = tryResolveBibli(bibliAlias, id)
            if (resolved) return { id: resolved, external: false }
          }
          if (!id.startsWith('bibli/')) return null
          const withoutPrefix = id.slice('bibli/'.length)
          const queryIndex = withoutPrefix.indexOf('?')
          const bibliPath = queryIndex === -1 ? withoutPrefix : withoutPrefix.slice(0, queryIndex)
          const query = queryIndex === -1 ? '' : withoutPrefix.slice(queryIndex)
          const localResolved = tryResolveBibli(bibliAlias, bibliPath)
          if (localResolved) return { id: `${localResolved}${query}`, external: false }
          const nodeResolved = tryResolveBibli(nodeBibliRoot, bibliPath)
          if (nodeResolved) return { id: `${nodeResolved}${query}`, external: false }
          return null
        },
      },
    ],
  },
  pwa: {
    registerType: 'autoUpdate',
    strategies: 'generateSW',
    injectRegister: 'auto',
    base: basePath,
    // Do NOT precache app-build-id.txt — NetworkOnly runtimeCaching fetches it fresh.
    includeAssets: ['icons/**/*', 'push-sw.js', 'favicon.ico', 'robots.txt'],
    manifest: {
      name: 'Незалейка',
      short_name: 'Незалейка',
      description: 'Планировщик полива комнатных растений',
      lang: 'ru',
      theme_color: '#f4f6f5',
      background_color: '#f4f6f5',
      display: 'standalone',
      orientation: 'portrait',
      scope: basePath,
      start_url: `${basePath}?v=${APP_BUILD_ID}`,
      id: basePath,
      icons: [
        { src: `${basePath}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
        { src: `${basePath}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
        {
          src: `${basePath}icons/icon-512-maskable.png`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
      shortcuts: [
        {
          name: 'Что полить',
          short_name: 'Полив',
          description: 'Открыть список на сегодня',
          url: basePath,
          icons: [{ src: `${basePath}icons/icon-192.png`, sizes: '192x192', type: 'image/png' }],
        },
        {
          name: 'Добавить растение',
          short_name: 'Добавить',
          description: 'Добавить новое растение',
          url: `${basePath}plants/add`,
          icons: [{ src: `${basePath}icons/icon-192.png`, sizes: '192x192', type: 'image/png' }],
        },
      ],
    },
    workbox: {
      importScripts: [`${basePath}push-sw.js`],
      // Skip bibli login/background webps (multi‑MB); they load on demand.
      globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,ttf}'],
      globIgnores: ['**/200.html', '**/404.html'],
      maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      // Must match a precached shell URL (see manifest: /nezaleika/ or index.html at base).
      navigateFallback: basePath,
      navigateFallbackDenylist: [
        /^\/api\//,
        /\/sw\.js$/,
        /\/workbox-.*\.js$/,
        /\/app-build-id\.txt$/,
      ],
      cleanupOutdatedCaches: true,
      clientsClaim: true,
      skipWaiting: true,
      runtimeCaching: [
        {
          urlPattern: ({ url }) =>
            url.pathname === '/app-build-id.txt' ||
            url.pathname === '/sw.js' ||
            /^\/workbox-.*\.js$/.test(url.pathname),
          handler: 'NetworkOnly',
        },
        {
          // Content-addressed photo URLs never change.
          urlPattern: /^https:\/\/nezaleika\.duckdns\.org\/api\/photos\/.*/i,
          handler: 'CacheFirst',
          options: {
            cacheName: 'plant-photos',
            expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 365 },
            cacheableResponse: { statuses: [200] },
          },
        },
        {
          urlPattern: /^https:\/\/nezaleika\.duckdns\.org\/api\/.*/i,
          handler: 'NetworkFirst',
          options: {
            cacheName: 'api-cache',
            networkTimeoutSeconds: 20,
            expiration: { maxEntries: 64, maxAgeSeconds: 300 },
          },
        },
      ],
    },
    client: {
      installPrompt: true,
      // autoUpdate + pwa-update.client: needRefresh → activate + hard reload
      periodicSyncForUpdates: 60,
    },
  },
})
