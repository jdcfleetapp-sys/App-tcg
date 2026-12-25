import { CASH_SHARE, STORE_SHARE } from '../engine/priceEngine'

/** `85 %`, con espacio que no se parte entre renglones. */
export function percentText(share: number): string {
  return `${Math.round(share * 100)}\u00a0%`
}

const label = (name: string, share: number) => `${name} (${percentText(share)})`

/** Los tres niveles, con el mismo nombre en la ficha, las carpetas y Cambios. */
export const PRICE_LEVEL_LABEL = {
  mercado: label('Mercado', 1),
  trato: label('Trato / Efectivo', CASH_SHARE),
  tienda: label('Tienda', STORE_SHARE),
}

/** Nivel al que equivale el porcentaje de un lado del cambio. Los demás porcentajes no tienen nombre. */
export function levelOfPercent(percent: number): string | null {
  if (percent === 100) return PRICE_LEVEL_LABEL.mercado
  return percent === Math.round(CASH_SHARE * 100) ? PRICE_LEVEL_LABEL.trato : null
}
