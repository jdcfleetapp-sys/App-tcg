/** Número para mostrar. Vacío si la fuente mandó un relleno: `NA`, `N/A`, `NA/NA`, `NaN/NaN`, `NA/188`. */
export function collectorLabel(value: string | null | undefined): string {
  const text = value?.trim() ?? ''
  return /^(?:n\/?an?|null|undefined|-|—)(?:\s*\/.*)?$/i.test(text) ? '' : text
}

/** Sets que imprimen siempre tres cifras: desde Espada y Escudo en occidente (minúsculas) y desde Sol y Luna en Japón. */
const THREE_DIGITS = /^(?:(?:swsh|sv|me)\d|(?:SM|S|SV|M)\d)/

/**
 * Número como viene impreso: `006/165` en 151, `4/102` en Base Set. `total` es el oficial del set; una secreta
 * queda por encima, como en la carta (`199/165`).
 */
export function printedNumber(localId: string, total: number | null, setId: string): string {
  const padded = /^\d+$/.test(localId) && (THREE_DIGITS.test(setId) || localId.startsWith('0'))
  const width = padded ? 3 : 0
  const number = localId.padStart(width, '0')
  return total == null ? number : `${number}/${String(total).padStart(width, '0')}`
}
