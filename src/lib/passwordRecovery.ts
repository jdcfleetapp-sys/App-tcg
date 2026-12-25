import { isAuthRetryableFetchError, type AuthError } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import { RECOVERY_PATH, recoveryLink, type RecoveryLink } from './recoveryLink'
import { supabase } from './supabase'

const FLAG_KEY = 'app-tcg.passwordRecovery.v1'

/** `ready` permite escribir la contraseña nueva; `invalid` y `offline` piden otro enlace. */
export type RecoveryState = 'idle' | 'checking' | 'ready' | 'invalid' | 'offline'

let state: RecoveryState = 'idle'
const listeners = new Set<() => void>()

function setState(next: RecoveryState) {
  state = next
  for (const listener of listeners) listener()
}

/** Recargar la página a medias no debe obligar a pedir otro correo. Guarda de quién es la recuperación. */
function savedUser(): string | null {
  try {
    return sessionStorage.getItem(FLAG_KEY)
  } catch {
    return null
  }
}

function saveUser(userId: string | null) {
  try {
    if (userId) sessionStorage.setItem(FLAG_KEY, userId)
    else sessionStorage.removeItem(FLAG_KEY)
  } catch {
    // Sin almacenamiento solo se pierde al recargar.
  }
}

function failed(error: AuthError | null): RecoveryState {
  return error && isAuthRetryableFetchError(error) ? 'offline' : 'invalid'
}

async function check(link: RecoveryLink): Promise<void> {
  if (link.tokenHash) {
    const { error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: link.tokenHash })
    if (error) return setState(failed(error))
    history.replaceState(history.state, '', RECOVERY_PATH)
    return
  }
  if (link.hasError) return setState('invalid')
  const { error } = await supabase.auth.initialize()
  if (error) return setState(failed(error))
  if (!link.hasCode) {
    const { data } = await supabase.auth.getSession()
    return setState(data.session && data.session.user.id === savedUser() ? 'ready' : 'invalid')
  }
  // Con el código canjeado, Supabase avisa con PASSWORD_RECOVERY un instante después. Si no avisa, el código no era de esto.
  setTimeout(() => {
    if (state === 'checking') setState('invalid')
  }, 1000)
}

/** Se llama una vez al cargar la app, antes de que el cliente de Supabase quite el código de la dirección. */
export function startPasswordRecovery(): void {
  const link = recoveryLink(window.location)
  supabase.auth.onAuthStateChange((event, session) => {
    // El aviso también llega a las otras pestañas abiertas: solo responde la que abrió el enlace.
    if (event !== 'PASSWORD_RECOVERY' || !session || !(link.hasCode || link.tokenHash)) return
    saveUser(session.user.id)
    setState('ready')
  })
  if (!link.onPath) return
  setState('checking')
  void check(link).catch(() => setState('invalid'))
}

/** Cierra la recuperación y deja la app en Explorar. */
export function finishPasswordRecovery(): void {
  saveUser(null)
  if (recoveryLink(window.location).onPath) history.replaceState(null, '', '/explorar')
  setState('idle')
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function usePasswordRecovery(): RecoveryState {
  return useSyncExternalStore(subscribe, () => state)
}
