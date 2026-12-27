import { CASH_SHARE, STORE_SHARE } from './priceEngine.ts'

/** `85 %`, con espacio que no se parte entre renglones. */
export function percentText(share: number): string {
  return `${Math.round(share * 100)}\u00a0%`
}

const label = (name: string, share: number) => `${name} (${percentText(share)})`

/** Los niveles, con el mismo nombre en la ficha, las carpetas y Cambios. */
export const PRICE_LEVEL_LABEL = {
  mercado: label('Mercado', 1),
  trato: label('Trato / Efectivo', CASH_SHARE),
  tienda: label('Precio en tienda', STORE_SHARE),
  venta: label('Venta a tienda', 0.8),
  liquidacion: label('Liquidación / Lote', 0.7),
}

/** Nivel al que equivale el porcentaje de un lado del cambio. Los demás porcentajes no tienen nombre. */
export function levelOfPercent(percent: number): string | null {
  if (percent === Math.round(STORE_SHARE * 100)) return PRICE_LEVEL_LABEL.tienda
  if (percent === 100) return PRICE_LEVEL_LABEL.mercado
  if (percent === Math.round(CASH_SHARE * 100)) return PRICE_LEVEL_LABEL.trato
  if (percent === 80) return PRICE_LEVEL_LABEL.venta
  if (percent === 70) return PRICE_LEVEL_LABEL.liquidacion
  return null
}
