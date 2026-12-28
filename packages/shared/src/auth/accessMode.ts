import { MIN_PASSWORD } from './authErrors.ts'

/** Pantalla de acceso, igual en la web y en la app. */
export type AccessMode = 'signin' | 'signup' | 'recover'

/** Los dos modos del selector de arriba, en el orden en que se ven. */
export const ACCESS_TABS = [
  { value: 'signin', label: 'Iniciar sesión' },
  { value: 'signup', label: 'Crear cuenta' },
] as const

export const ACCOUNT_EXISTS = 'Ese correo ya tiene cuenta. Inicia sesión.'
export const CONFIRM_EMAIL = 'Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.'

/** `?mode=signup` abre directo en Crear cuenta. Cualquier otro valor, en Iniciar sesión. */
export function accessModeFrom(param: unknown): AccessMode {
  const value: unknown = Array.isArray(param) ? param[0] : param
  return value === 'signup' || value === 'recover' ? value : 'signin'
}

/** A dónde lleva el enlace de abajo. Desde Recuperar contraseña se vuelve a Iniciar sesión. */
export function switchAccessMode(mode: AccessMode): AccessMode {
  return mode === 'signin' ? 'signup' : 'signin'
}

export function switchAccessLabel(mode: AccessMode): string {
  if (mode === 'signin') return '¿No tienes cuenta? Crear cuenta'
  return mode === 'signup' ? '¿Ya tienes cuenta? Iniciar sesión' : 'Volver a iniciar sesión'
}

/** Qué falta para enviar el formulario, o null si está completo. */
export function accessFormError(mode: AccessMode, email: string, password: string): string | null {
  const address = email.trim()
  if (!address) return 'Escribe tu correo.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(address)) return 'Escribe un correo válido, por ejemplo tu@correo.com.'
  if (mode === 'recover') return null
  if (!password) return 'Escribe tu contraseña.'
  if (mode === 'signup' && password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`
  return null
}

/** Ya hay algo escrito en cada campo del formulario; si es válido lo dice `accessFormError` al enviar. */
export function accessFormFilled(mode: AccessMode, email: string, password: string): boolean {
  return email.trim() !== '' && (mode === 'recover' || password !== '')
}

export type SignUpOutcome = 'signed-in' | 'confirm-email' | 'already-registered'

/**
 * Con la confirmación por correo activa, Supabase responde sin error a un correo que ya existe: devuelve un usuario
 * con `identities` vacío. Sin distinguirlo, la persona esperaría un correo que no llega.
 */
export function signUpOutcome(data: { session: unknown; user: { identities?: readonly unknown[] | null } | null }): SignUpOutcome {
  if (data.session) return 'signed-in'
  return data.user?.identities?.length === 0 ? 'already-registered' : 'confirm-email'
}
