import { readCheckoutReturn } from '../subscription/checkoutReturn'

export type AdminSection = 'solicitudes' | 'estadisticas' | 'avisos' | 'cuentas-pro'
export type ProfileSection = 'resumen' | 'suscripcion' | 'vendedor' | 'ajustes' | AdminSection

/** `?tab=` de cada sección de `/perfil`. Resumen es la inicial y no lleva. */
const PARAM: Record<ProfileSection, string | null> = {
  resumen: null,
  suscripcion: 'pro',
  vendedor: 'tienda',
  ajustes: 'ajustes',
  solicitudes: 'admin',
  estadisticas: 'estadisticas',
  avisos: 'avisos',
  'cuentas-pro': 'cuentas-pro',
}

/** Sección que pide la dirección. Al volver de pagar llega `?suscripcion=`, que también abre PRO. */
export function profileSectionFrom(location: { pathname: string; search: string }): ProfileSection {
  if (location.pathname.replace(/\/+$/, '') !== '/perfil') return 'resumen'
  if (readCheckoutReturn(location.search)) return 'suscripcion'
  const value = new URLSearchParams(location.search).get('tab')
  return (Object.keys(PARAM) as ProfileSection[]).find((section) => value !== null && PARAM[section] === value) ?? 'resumen'
}

/** La misma dirección con la sección puesta; conserva cualquier otro parámetro. */
export function searchForProfile(search: string, section: ProfileSection): string {
  const params = new URLSearchParams(search)
  const value = PARAM[section]
  if (value) params.set('tab', value)
  else params.delete('tab')
  const next = params.toString()
  return next ? `?${next}` : ''
}
