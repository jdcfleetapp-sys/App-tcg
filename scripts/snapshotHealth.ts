/** Decide si el snapshot diario guardó lo normal. Sin red ni base, para poder probarlo. */
const MIN_SHARE = 0.6
/** Con menos días de referencia un número bajo no dice nada. */
const MIN_DAYS = 3

export type SnapshotHealth = { ok: boolean; saved: number; usual: number | null; message: string }

/** `recent`: filas de los días anteriores. Los días en cero son fallas: no bajan la referencia. */
export function assessSnapshot(saved: number, recent: number[]): SnapshotHealth {
  const days = recent.filter((count) => count > 0).sort((left, right) => left - right)
  const usual = days.length < MIN_DAYS ? null : days[Math.floor(days.length / 2)]!
  if (saved === 0) return { ok: false, saved, usual, message: 'El snapshot no guardó ningún precio.' }
  if (usual != null && saved < usual * MIN_SHARE) {
    return { ok: false, saved, usual, message: `El snapshot guardó ${saved} precios y lo normal son ${usual}: el historial de hoy quedó incompleto.` }
  }
  return { ok: true, saved, usual, message: `Precios de hoy en la base: ${saved}${usual == null ? '' : ` (normal: ${usual})`}.` }
}

/** Repite una lectura o escritura que falló por algo pasajero. Un 404 u otro rechazo del servidor no se repite. */
export async function withRetry<T>(task: () => Promise<T>, waits: number[] = [1_000, 5_000]): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await task()
    } catch (error) {
      const status = Number(/^(\d{3}) /.exec(error instanceof Error ? error.message : '')?.[1])
      const permanent = status >= 400 && status < 500 && status !== 429 && status !== 408
      const wait = waits[attempt]
      if (permanent || wait == null) throw error
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
}
