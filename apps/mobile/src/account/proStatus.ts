import { formatMxn } from '../../../../packages/shared/src/pricing/currency.ts'

/** Textos y acciones de `Perfil → PRO`. Admin no pasa por cobro de la tienda. */

/** Las mismas que lee `scan-card` por foto (`MAX_PAGE_CARDS`). */
export const PAGE_CARD_LIMIT = 12
export const PRO_BENEFITS = [`Escaneo de Página: hasta ${PAGE_CARD_LIMIT} cartas por página`, '50 lecturas diarias', 'Carpetas ilimitadas'] as const
/** Solo si la tienda no entrega su precio. */
const PRO_MONTHLY_MXN = 79

export function proPriceText(storePrice: string | null): string {
  return `${storePrice?.trim() || formatMxn(PRO_MONTHLY_MXN)} / mes`
}

export const ADMIN_PRO_DETAIL = 'Cuenta de administrador · Lecturas ilimitadas, escaneo de Página y carpetas ilimitadas'
export const PRO_ACTIVE_DETAIL = 'Escaneo de Página, 50 lecturas diarias y carpetas ilimitadas.'
export const PRO_FREE_DETAIL = 'Escaneo de Página, 50 lecturas diarias y carpetas ilimitadas.'

export type ProManageKind = 'admin' | 'store' | 'paywall'

export function proTabTitle(admin: boolean, pro: boolean): string {
  if (admin) return 'Cuenta de administrador'
  return pro ? 'Tu suscripción PRO está activa.' : 'Kardexia PRO'
}

export function proTabDetail(admin: boolean, pro: boolean): string {
  if (admin) return ADMIN_PRO_DETAIL
  return pro ? PRO_ACTIVE_DETAIL : PRO_FREE_DETAIL
}

export function proTabButton(admin: boolean, pro: boolean): string {
  if (admin) return 'Ver acceso de administrador'
  return pro ? 'Administrar PRO' : 'Ver Kardexia PRO'
}

/** Admin ve su acceso. Con PRO de tienda se abre la gestión. Sin plan, el paywall. */
export function proManageKind(admin: boolean, pro: boolean): ProManageKind {
  if (admin) return 'admin'
  if (pro) return 'store'
  return 'paywall'
}

export function storeSubscriptionsUrl(os: string, androidPackage = 'app.kardexia.mobile'): string {
  if (os === 'ios') return 'https://apps.apple.com/account/subscriptions'
  return `https://play.google.com/store/account/subscriptions?package=${androidPackage}`
}
