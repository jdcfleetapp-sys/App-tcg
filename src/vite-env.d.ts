/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Identificador de este build; el mismo que publica `/version.json`. */
declare const __BUILD_ID__: string

interface WindowEventMap {
  'vite:preloadError': Event
}

declare module 'virtual:pwa-register' {
  export function registerSW(options?: {
    immediate?: boolean
    onNeedReload?: () => void
    onRegisteredSW?: (swUrl: string, registration: ServiceWorkerRegistration | undefined) => void
    onRegisterError?: (error: unknown) => void
  }): (reloadPage?: boolean) => Promise<void>
}

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_MEDIA_PROVIDER?: string
  readonly VITE_ADMIN_EMAILS?: string
  readonly VITE_PUBLIC_APP_URL?: string
  readonly VITE_SENTRY_DSN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
