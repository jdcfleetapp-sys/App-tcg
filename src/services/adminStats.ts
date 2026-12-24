import { dailySeriesFrom, type DayPoint } from '../lib/dailySeries'
import { supabase } from '../lib/supabase'

export const ADMIN_PERIODS = [7, 30, 90] as const
export type AdminPeriod = (typeof ADMIN_PERIODS)[number]

/** Mismo rango que `set_scan_daily_limit()` y el CHECK de `app_settings` (`030`). */
export const SCAN_LIMIT_MIN = 100
export const SCAN_LIMIT_MAX = 100_000

export type StoreRank = {
  name: string
  slug: string | null
  activeListings: number
  views: number
  whatsappClicks: number
  linkClicks: number
}

export type AdminStats = {
  days: number
  scanLimit: number
  daily: DayPoint[]
  users: { total: number; newWeek: number; newPeriod: number; activeWeek: number; activePeriod: number }
  content: { binders: number; cards: number; watchlist: number; trades: number }
  ai: { scansToday: number; gradedToday: number }
  market: { stores: number; pending: number; activeListings: number; views: number; whatsappClicks: number; linkClicks: number }
  ranking: StoreRank[]
}

type Row = Record<string, unknown>

function count(value: unknown): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? Math.trunc(numeric) : 0
}

function group(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {}
}

export async function getAdminStats(days: AdminPeriod): Promise<AdminStats> {
  const { data, error } = await supabase.rpc('get_admin_stats', { p_days: days })
  if (error) throw new Error('No pude cargar las estadísticas.')
  const all = group(data)
  const [users, content, ai, market] = [group(all.users), group(all.content), group(all.ai), group(all.market)]
  return {
    days: count(all.days),
    scanLimit: count(all.scan_global_daily_limit),
    daily: dailySeriesFrom(all.daily_series),
    users: {
      total: count(users.total),
      newWeek: count(users.new_7d),
      newPeriod: count(users.new_period),
      activeWeek: count(users.active_7d),
      activePeriod: count(users.active_period),
    },
    content: {
      binders: count(content.binders),
      cards: count(content.cards),
      watchlist: count(content.watchlist),
      trades: count(content.trades),
    },
    ai: { scansToday: count(ai.scans_today), gradedToday: count(ai.graded_today) },
    market: {
      stores: count(market.stores),
      pending: count(market.pending),
      activeListings: count(market.active_listings),
      views: count(market.views),
      whatsappClicks: count(market.whatsapp_clicks),
      linkClicks: count(market.link_clicks),
    },
    ranking: (Array.isArray(all.ranking) ? (all.ranking as Row[]) : []).map((row) => ({
      name: typeof row.name === 'string' ? row.name : 'Vendedor verificado',
      slug: typeof row.store_slug === 'string' ? row.store_slug : null,
      activeListings: count(row.active_listings),
      views: count(row.views),
      whatsappClicks: count(row.whatsapp_clicks),
      linkClicks: count(row.link_clicks),
    })),
  }
}

/** Tope diario de escaneos de todas las cuentas. `scan-card` lo usa desde el siguiente escaneo. */
export async function setScanLimit(limit: number): Promise<void> {
  const { error } = await supabase.rpc('set_scan_daily_limit', { p_limit: limit })
  if (error) throw new Error('No pude guardar el tope. Intenta otra vez.')
}
