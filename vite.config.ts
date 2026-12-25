import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { sharedAlias } from './packages/shared/alias'

/** Commit y hora: volver a desplegar el mismo commit también cuenta como versión nueva. */
const buildId = `${process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local'}-${Date.now().toString(36)}`

/** Las vistas previas al compartir piden direcciones completas. Mismo orden que `api/og-store.ts`. */
function publicAppUrl(mode: string): string {
  const own = loadEnv(mode, process.cwd(), 'VITE_').VITE_PUBLIC_APP_URL?.trim()
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return (own || (vercel ? `https://${vercel}` : '')).replace(/\/+$/, '')
}

export default defineConfig(({ mode }) => ({
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  resolve: { alias: sharedAlias },
  build: {
    rolldownOptions: {
      output: {
        // Las librerías cambian poco: aparte, un despliegue no obliga a descargarlas otra vez.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    {
      name: 'public-app-url',
      transformIndexHtml: (html) => html.replaceAll('__PUBLIC_APP_URL__', publicAppUrl(mode)),
    },
    {
      name: 'version-json',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ buildId }) })
      },
    },
    {
      name: 'local-geo',
      configureServer(server) {
        server.middlewares.use('/api/geo', (_req, res) => {
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-store')
          res.end(JSON.stringify({ country: 'MX' }))
        })
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'manifest.webmanifest',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'brand/kardexia-mark.webp',
      ],
      manifest: false,
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // El HTML siempre sale de la red. La copia guardada solo se usa sin conexión:
        // `navigateFallback` y `directoryIndex` la servían primero y dejaban ver versiones viejas.
        navigateFallback: null,
        directoryIndex: null,
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
            options: { precacheFallback: { fallbackURL: 'index.html' } },
          },
          // Imágenes de TCGdex, con el modo que traiga cada petición: el PDF pide CORS por su cuenta para el canvas.
          // Solo se guardan respuestas 200 legibles; una opaca ocuparía unos 7 MB de cuota y podría ser un 404.
          // Las `<img>` normales quedan en la caché HTTP del navegador (TCGdex las marca por un año).
          // tcgplayer-cdn no manda CORS y no pasa por aquí: el navegador la carga directo.
          {
            urlPattern: ({ url }) => url.hostname === 'assets.tcgdex.net',
            handler: 'CacheFirst',
            options: {
              cacheName: 'kardexia-card-images',
              cacheableResponse: { statuses: [200] },
              // Un 404 sin CORS o un corte de red llega como error de imagen normal y la app usa su respaldo.
              plugins: [{ handlerDidError: async () => Response.error() }],
              expiration: { maxEntries: 800, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
            },
          },
          {
            urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith('/logos/'),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'kardexia-logos',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 250, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true },
            },
          },
          // Listas de expansiones, sin precios: se muestran al instante y se actualizan por detrás.
          {
            urlPattern: ({ url }) =>
              url.hostname === 'api.tcgdex.net' && /^\/v2\/[a-z-]+\/(?:sets\/?$|series(?:\/|$))/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'kardexia-set-lists',
              cacheableResponse: { statuses: [200] },
              // api.tcgdex.net responde 404 sin CORS (`/v2/en/series/mc`): la app recibe un error de red normal.
              plugins: [{ handlerDidError: async () => Response.error() }],
              expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 7, purgeOnQuotaError: true },
            },
          },
          {
            urlPattern: ({ url }) =>
              /(?:^|\.)supabase\.co$/i.test(url.hostname) ||
              /(?:^|\.)tcgdex\.net$/i.test(url.hostname) ||
              /(?:^|\.)er-api\.com$/i.test(url.hostname),
            handler: 'NetworkOnly',
            // Mismo caso con una carta que no existe en ese idioma o sin conexión.
            options: { plugins: [{ handlerDidError: async () => Response.error() }] },
          },
        ],
      },
    }),
  ],
}))
