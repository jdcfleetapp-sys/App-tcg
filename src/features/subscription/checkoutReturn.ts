const PARAM = 'suscripcion'

/** `/perfil` con la sección de suscripción abierta. */
export const SUBSCRIPTION_PATH = `/perfil?${PARAM}=ver`

export type CheckoutReturn = 'ok' | 'cancelada' | 'ver'

export function readCheckoutReturn(search = window.location.search): CheckoutReturn | null {
  const value = new URLSearchParams(search).get(PARAM)
  return value === 'ok' || value === 'cancelada' || value === 'ver' ? value : null
}

export function clearCheckoutReturn(): void {
  const url = new URL(window.location.href)
  url.searchParams.delete(PARAM)
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`)
}
