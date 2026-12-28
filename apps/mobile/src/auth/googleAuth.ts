import { friendlyError } from '@kardexia/shared/text/friendlyError'
import * as Application from 'expo-application'
import Constants, { ExecutionEnvironment } from 'expo-constants'
import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'
import { NativeModules } from 'react-native'
import { supabase } from '../lib/supabase'
import { parseOAuthCallback } from './googleCallback'
import { isAuthCallbackUrl, resolveGoogleRedirect } from './googleRedirect'

WebBrowser.maybeCompleteAuthSession()

export type GoogleSignInResult = { ok: true } | { ok: false; cancelled: boolean; message: string }

const CANCELLED = 'Cancelaste el inicio con Google.'
const FAILED = 'No pude entrar con Google. Inténtalo otra vez.'

/** En Expo Go, `exp://<ip>:<puerto>/--/auth-callback`. En Dev Build o APK, `kardexia://auth-callback`. */
export function currentGoogleRedirect(): string {
  const createdUrl = Linking.createURL('auth-callback')
  return resolveGoogleRedirect({
    createdUrl,
    linkingUri: Constants.linkingUri ?? '',
    hostUri: Constants.expoConfig?.hostUri,
    bundleOrigin: metroBundleOrigin(),
    executionEnvironment: Constants.executionEnvironment ?? ExecutionEnvironment.Standalone,
    appOwnership: Constants.appOwnership,
    expoVersion: Constants.expoVersion,
    applicationId: Application.applicationId,
  })
}

/** Origen HTTP de Metro. En Expo Go Android, `Constants.linkingUri` puede llegar vacío. */
function metroBundleOrigin(): string | null {
  const source = NativeModules.SourceCode as { scriptURL?: string; getConstants?: () => { scriptURL?: string } } | undefined
  const scriptURL = source?.scriptURL ?? source?.getConstants?.()?.scriptURL
  if (!scriptURL) return null
  try {
    const parsed = new URL(scriptURL.startsWith('/') ? `file://${scriptURL}` : scriptURL)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : null
  } catch {
    return null
  }
}

/** Completa la sesión con el código PKCE o con los tokens del fragmento. */
export async function sessionFromRedirect(url: string): Promise<void> {
  const callback = parseOAuthCallback(url)
  if (callback.error) throw new Error(oauthMessage(callback.error, callback.errorDescription))
  if (callback.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(callback.code)
    if (error) {
      const { data } = await supabase.auth.getSession()
      if (data.session) return
      throw error
    }
    return
  }
  if (!callback.accessToken || !callback.refreshToken) throw new Error(FAILED)
  const { error } = await supabase.auth.setSession({ access_token: callback.accessToken, refresh_token: callback.refreshToken })
  if (error) {
    const { data } = await supabase.auth.getSession()
    if (data.session) return
    throw error
  }
}

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  const redirectTo = currentGoogleRedirect()
  if (__DEV__) {
    console.log('[auth] Google redirectTo:', redirectTo)
    console.log('[auth] Google runtime:', {
      createdUrl: Linking.createURL('auth-callback'),
      linkingUri: Constants.linkingUri,
      executionEnvironment: Constants.executionEnvironment,
      appOwnership: Constants.appOwnership,
      expoVersion: Constants.expoVersion,
      applicationId: Application.applicationId,
      bundleOrigin: metroBundleOrigin(),
    })
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  })
  if (error || !data.url) return { ok: false, cancelled: false, message: error?.message ? oauthMessage(error.message) : FAILED }

  try {
    const callbackUrl = await waitForOAuthReturn(data.url, redirectTo)
    if (!callbackUrl) return { ok: false, cancelled: true, message: CANCELLED }
    await sessionFromRedirect(callbackUrl)
    return { ok: true }
  } catch (reason) {
    const message = friendlyError(reason, FAILED)
    return { ok: false, cancelled: false, message }
  }
}

/**
 * Android a veces entrega el deep link a Expo Router y `openAuthSessionAsync` no resuelve.
 * El listener cubre ese retorno mientras dura la sesión de Google.
 */
async function waitForOAuthReturn(authUrl: string, redirectTo: string): Promise<string | null> {
  let stop: (() => void) | undefined
  const fromLink = new Promise<string>((resolve) => {
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (isAuthCallbackUrl(url)) resolve(url)
    })
    stop = () => sub.remove()
  })
  try {
    const winner = await Promise.race([
      WebBrowser.openAuthSessionAsync(authUrl, redirectTo).then((result) => ({ source: 'browser' as const, result })),
      fromLink.then((url) => ({ source: 'link' as const, url })),
    ])
    if (winner.source === 'link') {
      void WebBrowser.dismissBrowser().catch(() => undefined)
      return winner.url
    }
    if (winner.result.type === 'success' && winner.result.url) return winner.result.url
    // En Android el Custom Tab a veces se cierra (`dismiss`) un instante antes de entregar el deep link.
    const late = await Promise.race([
      fromLink,
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), 2000)
      }),
    ])
    return late
  } finally {
    stop?.()
  }
}

function oauthMessage(code: string, description?: string | null): string {
  const text = `${code} ${description ?? ''}`.toLowerCase()
  if (/access_denied|cancel/.test(text)) return CANCELLED
  if (/provider is not enabled|unsupported provider/.test(text)) return 'Google todavía no está habilitado en Kardexia. Entra con correo.'
  if (/network|fetch/.test(text)) return 'No pude conectarme. Revisa tu conexión e intenta otra vez.'
  return FAILED
}
