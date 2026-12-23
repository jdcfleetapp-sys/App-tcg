/** Número para mostrar. Vacío si la fuente mandó un relleno: `NA`, `N/A`, `NA/NA`, `NaN/NaN`, `NA/188`. */
export function collectorLabel(value: string | null | undefined): string {
  const text = value?.trim() ?? ''
  return /^(?:n\/?an?|null|undefined|-|—)(?:\s*\/.*)?$/i.test(text) ? '' : text
}
