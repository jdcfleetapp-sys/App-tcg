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
    }),
  ],
})
