import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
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
        navigateFallback: '/index.html',
        runtimeCaching: [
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
