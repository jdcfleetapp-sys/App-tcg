import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** Commit y hora: volver a desplegar el mismo commit también cuenta como versión nueva. */
const buildId = `${process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local'}-${Date.now().toString(36)}`

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  plugins: [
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
        'brand/kardexia-icon.png',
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
          {
            urlPattern: ({ url }) =>
              /(?:^|\.)supabase\.co$/i.test(url.hostname) ||
              /(?:^|\.)tcgdex\.net$/i.test(url.hostname) ||
              /(?:^|\.)tcgcsv\.com$/i.test(url.hostname) ||
              /(?:^|\.)pokemontcg\.io$/i.test(url.hostname) ||
              /(?:^|\.)er-api\.com$/i.test(url.hostname),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
})
