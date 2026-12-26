import { supabase } from '../platform/platform.ts'

/** Igual que `MAX_CARDS` en la Edge Function `refresh-prices`. */
const BATCH = 40
const ASK_AGAIN_MS = 60 * 60 * 1000
const COLLECT_MS = 400
const TIMEOUT_MS = 90_000

const asked = new Map<string, number>()
const queue = new Set<string>()
let running = false
let pausedUntil = 0

/**
 * Pide al servidor que guarde el precio y la ficha de estas cartas. El navegador nunca escribe el caché:
 * manda los ids y el servidor lee las fuentes. No bloquea ni avisa; la pantalla ya calculó su precio.
 */
export function requestPriceRefresh(cardIds: string[]): void {
  const now = Date.now()
  for (const id of cardIds) {
    if (!id || now - (asked.get(id) ?? 0) < ASK_AGAIN_MS) continue
    asked.set(id, now)
    queue.add(id)
  }
  if (queue.size === 0 || running) return
  running = true
  // Junta lo que piden varias pantallas a la vez en una sola llamada.
  setTimeout(() => void flush(), COLLECT_MS)
}

async function flush(): Promise<void> {
  try {
    while (queue.size > 0) {
      const batch = [...queue].slice(0, BATCH)
      for (const id of batch) queue.delete(id)
      if (!(await send(batch))) for (const id of batch) asked.delete(id)
    }
  } finally {
    running = false
  }
}

async function send(cardIds: string[]): Promise<boolean> {
  if (Date.now() < pausedUntil) return false
  try {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return false
    const { error } = await supabase.functions.invoke('refresh-prices', {
      body: { cardIds },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!error) return true
    const status = (error as { context?: { status?: number } }).context?.status
    if (status === 429) pausedUntil = Date.now() + ASK_AGAIN_MS
    return false
  } catch {
    return false
  }
}
