import { supabase } from '../lib/supabase'

export type ListingEvent = 'view' | 'whatsapp' | 'link'

export const STATS_DAYS = 30

export type ListingStats = { views: number; whatsappClicks: number; linkClicks: number }

export type SellerStats = { totals: ListingStats; byListing: Map<string, ListingStats> }

const SEEN_KEY = 'app-tcg.listingEvents.v1'
/** Respaldo si el navegador bloquea `sessionStorage`. */
let memory: string[] = []

function readSeen(): string[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return memory
  }
}

function writeSeen(seen: string[]): void {
  memory = seen
  try {
    sessionStorage.setItem(SEEN_KEY, JSON.stringify(seen))
  } catch {
    // Queda en memoria: recargar podría contar otra vez, pero la pantalla sigue.
  }
}

/**
 * Cuenta una vista o un clic, una vez por publicación y sesión del navegador. No espera ni avisa:
 * medir no debe frenar la ficha ni el enlace. Si no llegó a la base, se podrá contar después.
 */
export function trackListingEvent(listingId: string, event: ListingEvent): void {
  const key = `${event}:${listingId}`
  const seen = readSeen()
  if (seen.includes(key)) return
  writeSeen([...seen, key])
  const forget = () => writeSeen(readSeen().filter((item) => item !== key))
  void Promise.resolve(supabase.rpc('track_listing_event', { p_listing_id: listingId, p_event: event })).then(({ error }) => {
    if (error) forget()
  }, forget)
}

function count(value: unknown): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? Math.trunc(numeric) : 0
}

export async function getSellerStats(days = STATS_DAYS): Promise<SellerStats> {
  const { data, error } = await supabase.rpc('get_seller_stats_summary', { p_days: days })
  if (error) throw new Error(error.message)
  const summary = (data ?? {}) as Record<string, unknown>
  const rows = Array.isArray(summary.listings) ? (summary.listings as Record<string, unknown>[]) : []
  return {
    totals: {
      views: count(summary.total_views),
      whatsappClicks: count(summary.total_whatsapp_clicks),
      linkClicks: count(summary.total_link_clicks),
    },
    byListing: new Map(
      rows.map((row) => [
        String(row.listing_id),
        { views: count(row.views), whatsappClicks: count(row.whatsapp_clicks), linkClicks: count(row.link_clicks) },
      ]),
    ),
  }
}
