import { safeGetItem, safeSetItem } from '../../../../packages/shared/src/lib/storage.ts'

const KEY = 'kardexia.scanRemaining.v1'
const MEXICO_OFFSET_MS = 6 * 60 * 60 * 1000

/**
 * Día de los topes del servidor (`mexico_day()`): la Ciudad de México está en UTC-6 todo el año desde 2022,
 * así que el día cambia a las 06:00 UTC.
 */
export function mexicoDay(now: number): string {
  return new Date(now - MEXICO_OFFSET_MS).toISOString().slice(0, 10)
}

/** Lo último que dijo `scan-card`, solo si es de hoy: al cambiar el día el conteo ya no vale. */
export function readRemaining(now: number): number | null {
  try {
    const saved = JSON.parse(safeGetItem(KEY) ?? 'null') as { day?: unknown; remaining?: unknown } | null
    if (saved?.day !== mexicoDay(now) || typeof saved.remaining !== 'number') return null
    return saved.remaining
  } catch {
    return null
  }
}

export function saveRemaining(remaining: number, now: number): void {
  safeSetItem(KEY, JSON.stringify({ day: mexicoDay(now), remaining }))
}

/** Texto bajo los modos. `null` en `remaining` es que el servidor todavía no dijo cuántas quedan hoy. */
export function remainingText(remaining: number | null, unlimited: boolean, dailyLimit: number): string {
  if (unlimited) return 'Lecturas sin tope'
  if (remaining == null) return `${dailyLimit} lecturas al día · se renuevan a medianoche (hora de México)`
  if (remaining <= 0) return 'Sin lecturas por hoy · se renuevan a medianoche (hora de México)'
  return remaining === 1 ? 'Te queda 1 lectura hoy' : `Te quedan ${remaining} lecturas hoy`
}
