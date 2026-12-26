/** Número para mostrar. Vacío si la fuente mandó un relleno: `NA`, `N/A`, `NA/NA`, `NaN/NaN`, `NA/188`. */
export function collectorLabel(value: string | null | undefined): string {
  const text = value?.trim() ?? ''
  return /^(?:n\/?an?|null|undefined|-|—)(?:\s*\/.*)?$/i.test(text) ? '' : text
}

/** Sets que imprimen siempre tres cifras: desde Espada y Escudo en occidente (minúsculas) y desde Sol y Luna en Japón. */
const THREE_DIGITS = /^(?:(?:swsh|sv|me)\d|(?:SM|S|SV|M)\d)/

/**
 * Promos: imprimen su código (`SWSH069`, `SM01`, `XY01`) y no tienen total. Las de Escarlata y Púrpura y las de
 * Megaevolución vienen solo con la cifra (`056`) y se imprimen con su sigla.
 */
const PROMO_PREFIX: Record<string, string> = {
  basep: '',
  np: '',
  dpp: '',
  hgssp: '',
  bwp: '',
  xyp: '',
  smp: '',
  swshp: '',
  svp: 'SVP',
  mep: 'MEP',
}

export function isPromoSet(setId: string): boolean {
  return Object.prototype.hasOwnProperty.call(PROMO_PREFIX, setId)
}

/**
 * Número como viene impreso: `006/165` en 151, `4/102` en Base Set. `total` es el oficial del set; una secreta
 * queda por encima, como en la carta (`199/165`). Las promos quedan sin total.
 */
export function printedNumber(localId: string, total: number | null, setId: string): string {
  const promo = isPromoSet(setId) ? PROMO_PREFIX[setId] : undefined
  if (promo != null) return /^\d+$/.test(localId) && promo ? `${promo}${localId.padStart(3, '0')}` : localId
  const padded = /^\d+$/.test(localId) && (THREE_DIGITS.test(setId) || localId.startsWith('0'))
  const width = padded ? 3 : 0
  const number = localId.padStart(width, '0')
  return total == null ? number : `${number}/${String(total).padStart(width, '0')}`
}
