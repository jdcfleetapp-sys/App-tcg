import { safeGetItem, safeSetItem } from '../../../../packages/shared/src/lib/storage.ts'

const KEY = 'kardexia.scanRemaining.v1'
let quotaUser = ''

/** Las lecturas se guardan por cuenta: un admin no hereda el 0 de otra sesión. */
export function bindScanQuota(userId: string | null) {
  quotaUser = userId ?? ''
}

function storeKey(): string {
  return quotaUser ? `${KEY}.${quotaUser}` : KEY
}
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
    const saved = JSON.parse(safeGetItem(storeKey()) ?? 'null') as { day?: unknown; remaining?: unknown; unlimited?: unknown } | null
    if (saved?.day !== mexicoDay(now) || typeof saved.remaining !== 'number') return null
    return saved.remaining
  } catch {
    return null
  }
}

export function saveRemaining(remaining: number, now: number): void {
  safeSetItem(storeKey(), JSON.stringify({ day: mexicoDay(now), remaining, unlimited: false }))
}

export function readUnlimited(now: number): boolean {
  try {
    const saved = JSON.parse(safeGetItem(storeKey()) ?? 'null') as { day?: unknown; unlimited?: unknown } | null
    return saved?.day === mexicoDay(now) && saved.unlimited === true
  } catch {
    return false
  }
}

export function saveUnlimited(now: number): void {
  safeSetItem(storeKey(), JSON.stringify({ day: mexicoDay(now), remaining: null, unlimited: true }))
}

/** Sin lecturas hoy y sin tope de admin: no se dispara ni se abre Galería. */
export function scansExhausted(remaining: number | null, unlimited: boolean): boolean {
  return !unlimited && remaining === 0
}

/** Texto bajo los modos. `null` en `remaining` es que el servidor todavía no dijo cuántas quedan hoy. */
export function remainingText(remaining: number | null, unlimited: boolean, dailyLimit: number): string {
  if (unlimited) return 'Lecturas sin tope'
  if (remaining == null) return `${dailyLimit} lecturas al día · Se renuevan a las 00:00 (CDMX)`
  if (remaining <= 0) return 'Sin lecturas hoy · Se renuevan a las 00:00 (CDMX)'
  return remaining === 1 ? 'Te queda 1 lectura hoy' : `Te quedan ${remaining} lecturas hoy`
}
