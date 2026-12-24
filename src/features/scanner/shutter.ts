/** Tiempo mínimo entre dos disparos, contado desde que se toca el botón. */
export const CARD_COOLDOWN_MS = 1000
export const PAGE_COOLDOWN_MS = 1500
/** Hojas que se analizan a la vez: cada foto pesa varios MB en la memoria del teléfono. */
export const MAX_PENDING_PAGES = 2

export type Shutter = {
  ready: () => boolean
  /** Corre `capture` si el disparador está libre. Devuelve null si había otra toma en curso o recién hecha. */
  shoot: <T>(cooldownMs: number, capture: () => Promise<T>) => Promise<T | null>
}

/**
 * Un solo disparo a la vez. El bloqueo es inmediato: el estado de React llega un cuadro tarde y dejaba pasar
 * el segundo toque de un doble toque. `onBusy` avisa a la pantalla.
 */
export function createShutter(onBusy: (busy: boolean) => void): Shutter {
  let busy = false
  return {
    ready: () => !busy,
    async shoot(cooldownMs, capture) {
      if (busy) return null
      busy = true
      onBusy(true)
      const startedAt = Date.now()
      try {
        return await capture()
      } finally {
        setTimeout(() => {
          busy = false
          onBusy(false)
        }, Math.max(0, cooldownMs - (Date.now() - startedAt)))
      }
    },
  }
}
