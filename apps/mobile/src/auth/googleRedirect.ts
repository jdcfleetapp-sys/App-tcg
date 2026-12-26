const EXPO_GO_APP_IDS = new Set(['host.exp.exponent', 'host.exp.Exponent'])

/** Expo Go no registra `kardexia://`: el retorno tiene que ser `exp://…/--/auth-callback`. */
export function isExpoGoRuntime(
  executionEnvironment: string,
  appOwnership: string | null | undefined,
  extras?: {
    linkingUri?: string | null
    expoVersion?: string | null
    createdUrl?: string | null
    applicationId?: string | null
  },
): boolean {
  if (isExpoGoAppId(extras?.applicationId)) return true
  if (appOwnership === 'expo') return true
  if (extras?.expoVersion) return true
  if (isExpoScheme(extras?.linkingUri) || isExpoScheme(extras?.createdUrl)) return true
  // StoreClient solo, sin otra señal de Expo Go, también lo reporta un Dev Build: ahí el esquema es `kardexia`.
  return executionEnvironment === 'storeClient' && appOwnership === 'expo'
}

export function isExpoGoAppId(applicationId: string | null | undefined): boolean {
  return typeof applicationId === 'string' && EXPO_GO_APP_IDS.has(applicationId)
}

/**
 * URI de retorno de Google.
 * Expo Go: `exp://<ip>:<puerto>/--/auth-callback`.
 * Dev Build o APK: `kardexia://auth-callback`.
 */
export function googleRedirectTo(options: { expoGo: boolean; expoGoUrl: string }): string {
  if (options.expoGo) return options.expoGoUrl
  return 'kardexia://auth-callback'
}

/**
 * Elige el `redirectTo` real.
 * En Android, Expo Go puede reportar `executionEnvironment: bare` y `linkingUri` vacío:
 * el módulo nativo de constants se lee antes de que Expo Go registre sus valores.
 * En ese caso el paquete es `host.exp.exponent` y la URL sale del origen de Metro.
 */
export function resolveGoogleRedirect(input: {
  createdUrl: string
  linkingUri: string
  hostUri?: string | null
  bundleOrigin?: string | null
  executionEnvironment: string
  appOwnership: string | null | undefined
  expoVersion?: string | null
  applicationId?: string | null
}): string {
  const expoGo = isExpoGoRuntime(input.executionEnvironment, input.appOwnership, {
    linkingUri: input.linkingUri,
    expoVersion: input.expoVersion,
    createdUrl: input.createdUrl,
    applicationId: input.applicationId,
  })
  return googleRedirectTo({
    expoGo,
    expoGoUrl: expoGoCallbackUrl(input.createdUrl, input.linkingUri, input.hostUri, input.bundleOrigin),
  })
}

export function expoGoCallbackUrl(
  createdUrl: string,
  linkingUri: string,
  hostUri?: string | null,
  bundleOrigin?: string | null,
): string {
  if (isExpoScheme(createdUrl) && /auth-callback/i.test(createdUrl)) return createdUrl
  const fromLink = linkingUri.match(/^(exps?:\/\/[^/?#]+)/i)
  if (fromLink) return `${fromLink[1]}/--/auth-callback`
  const fromBundle = metroAuthCallbackUrl(bundleOrigin)
  if (fromBundle) return fromBundle
  if (hostUri) {
    const host = hostUri.replace(/^exps?:\/\//i, '').replace(/\/$/, '')
    if (host) return `exp://${host}/--/auth-callback`
  }
  return createdUrl
}

export function metroAuthCallbackUrl(bundleOrigin: string | null | undefined): string | null {
  if (!bundleOrigin) return null
  try {
    const parsed = new URL(bundleOrigin)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    const scheme = parsed.protocol === 'https:' ? 'exps' : 'exp'
    return `${scheme}://${parsed.host}/--/auth-callback`
  } catch {
    return null
  }
}

export function isAuthCallbackUrl(url: string): boolean {
  return /(?:^|[/:])auth-callback(?:[/?#]|$)/i.test(url)
}

function isExpoScheme(url: string | null | undefined): boolean {
  return typeof url === 'string' && /^exps?:\/\//i.test(url)
}
