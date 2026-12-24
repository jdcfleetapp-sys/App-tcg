/** El límite guardado es la medianoche siguiente: el último día con PRO es el que termina justo antes. */
export function lastDay(expiresAt: string): Date {
  return new Date(Date.parse(expiresAt) - 1)
}
