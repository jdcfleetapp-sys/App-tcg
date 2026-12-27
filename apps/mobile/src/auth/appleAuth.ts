import * as AppleAuthentication from 'expo-apple-authentication'
import * as Crypto from 'expo-crypto'
import { Platform } from 'react-native'
import { supabase } from '../lib/supabase'
import { appleDisplayName, appleFullName, isAppleCancel } from './appleAuthLogic'

export type AppleSignInResult = { ok: true } | { ok: false; cancelled: boolean; message: string }

const FAILED = 'No pude entrar con Apple. Inténtalo otra vez.'

export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false
  try {
    return await AppleAuthentication.isAvailableAsync()
  } catch {
    return false
  }
}

/** Nonce en claro para Supabase; Apple recibe el SHA-256. */
async function appleNonce(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const rawNonce = Crypto.randomUUID()
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce)
  return { rawNonce, hashedNonce }
}

async function saveAppleName(fullName: AppleAuthentication.AppleAuthenticationFullName | null): Promise<void> {
  const name = appleFullName(fullName)
  if (!name) return
  await supabase.auth.updateUser({
    data: {
      full_name: name,
      given_name: fullName?.givenName ?? undefined,
      family_name: fullName?.familyName ?? undefined,
    },
  })
  const displayName = appleDisplayName(name)
  if (!displayName) return
  const { data } = await supabase.auth.getUser()
  const userId = data.user?.id
  if (!userId) return
  const { data: profile } = await supabase.from('profiles').select('display_name').eq('id', userId).maybeSingle()
  const current = (profile as { display_name?: string | null } | null)?.display_name
  if (current) return
  await supabase.from('profiles').update({ display_name: displayName }).eq('id', userId)
}

export async function signInWithApple(): Promise<AppleSignInResult> {
  try {
    const { rawNonce, hashedNonce } = await appleNonce()
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    })
    if (!credential.identityToken) return { ok: false, cancelled: false, message: FAILED }
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: rawNonce,
    })
    if (error) {
      const text = `${error.message} ${error.code ?? ''}`.toLowerCase()
      if (/provider is not enabled|unsupported provider/.test(text)) {
        return { ok: false, cancelled: false, message: 'Apple todavía no está habilitado en Kardexia. Entra con correo.' }
      }
      return { ok: false, cancelled: false, message: FAILED }
    }
    await saveAppleName(credential.fullName).catch(() => undefined)
    return { ok: true }
  } catch (reason) {
    if (isAppleCancel(reason)) return { ok: false, cancelled: true, message: '' }
    return { ok: false, cancelled: false, message: FAILED }
  }
}
