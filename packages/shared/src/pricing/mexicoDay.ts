const MEXICO_OFFSET_MS = 6 * 60 * 60 * 1000

/**
 * Día de los topes y de las gráficas: la Ciudad de México está en UTC-6 todo el año desde 2022,
 * así que el día cambia a las 06:00 UTC.
 */
export function mexicoDay(now: number | Date = Date.now()): string {
  const ms = typeof now === 'number' ? now : now.getTime()
  return new Date(ms - MEXICO_OFFSET_MS).toISOString().slice(0, 10)
}
