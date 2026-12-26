import { makeRedirectUri } from 'expo-auth-session'
import * as WebBrowser from 'expo-web-browser'
import { supabase } from '../lib/supabase'
import { parseOAuthCallback } from './googleCallback'

WebBrowser.maybeCompleteAuthSession()

export const GOOGLE_REDIRECT = makeRedirectUri({ scheme: 'kardexia', path: 'auth-callback' })

export type GoogleSignInResult = { ok: true } | { ok: false; cancelled: boolean; message: string }

const CANCELLED = 'Cancelaste el inicio con Google.'
const FAILED = 'No pude entrar con Google. Inténtalo otra vez.'

/** Completa la sesión con el código PKCE o con los tokens del fragmento. */
export async function sessionFromRedirect(url: string): Promise<void> {
  const callback = parseOAuthCallback(url)
  if (callback.error) throw new Error(oauthMessage(callback.error, callback.errorDescription))
  if (callback.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(callback.code)
    if (error) throw error
    return
  }
  if (!callback.accessToken || !callback.refreshToken) throw new Error(FAILED)
  const { error } = await supabase.auth.setSession({ access_token: callback.accessToken, refresh_token: callback.refreshToken })
  if (error) throw error
}

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  const redirectTo = GOOGLE_REDIRECT
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  })
  if (error || !data.url) return { ok: false, cancelled: false, message: error?.message ? oauthMessage(error.message) : FAILED }
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo)
  if (result.type === 'cancel' || result.type === 'dismiss') return { ok: false, cancelled: true, message: CANCELLED }
  if (result.type !== 'success' || !result.url) return { ok: false, cancelled: false, message: FAILED }
  try {
    await sessionFromRedirect(result.url)
    return { ok: true }
  } catch (reason) {
    const message = reason instanceof Error && reason.message ? reason.message : FAILED
    return { ok: false, cancelled: false, message }
  }
}

function oauthMessage(code: string, description?: string | null): string {
  const text = `${code} ${description ?? ''}`.toLowerCase()
  if (/access_denied|cancel/.test(text)) return CANCELLED
  if (/provider is not enabled|unsupported provider/.test(text)) return 'Google todavía no está habilitado en Kardexia. Entra con correo.'
  if (/network|fetch/.test(text)) return 'No pude conectarme. Revisa tu conexión e intenta otra vez.'
  return FAILED
}
