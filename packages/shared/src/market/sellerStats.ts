import type { MarketListing } from '../types/market.ts'

export type ListingStats = { views: number; whatsappClicks: number; linkClicks: number }

export type SellerStoreTotals = ListingStats & { active: number }

function count(value: unknown): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? Math.trunc(numeric) : 0
}

/** Totales de `get_seller_stats_summary` más las publicaciones activas o por vencer. */
export function sellerStoreTotals(summary: Record<string, unknown> | null | undefined, listings: Pick<MarketListing, 'status' | 'expiresAt'>[], now = Date.now()): SellerStoreTotals {
  const active = listings.filter((listing) => listing.status === 'active' && Date.parse(listing.expiresAt) > now).length
  return {
    views: count(summary?.total_views),
    whatsappClicks: count(summary?.total_whatsapp_clicks),
    linkClicks: count(summary?.total_link_clicks),
    active,
  }
}
