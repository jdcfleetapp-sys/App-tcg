import type { CardCondition, CardLanguage } from '../engine/priceEngine'
import { dedupe } from '../lib/inflight'
import { readStoredCountry } from '../lib/geo'
import { supabase } from '../lib/supabase'
import { deleteListingPhotos, type ListingPhotoAsset } from './mediaStorage'

/** Igual que `free_active_limit` en `007_trades_and_market.sql`. Sube ambos para Plan PRO. */
export const FREE_ACTIVE_LISTING_LIMIT = 15

export type ListingType = 'sale' | 'trade' | 'both'
export type ListingStatus = 'active' | 'sold' | 'expired' | 'paused'

export type MarketSummary = {
  activeCount: number
  minPriceMxn: number | null
}

const marketSummaryMemory = new Map<string, MarketSummary>()

export type MarketListing = {
  id: string
  userId: string
  cardId: string
  cardName: string
  setName: string | null
  localId: string | null
  officialImageUrl: string | null
  binderCardId: string | null
  language: CardLanguage
  condition: CardCondition
  variant: string
  listingType: ListingType
  priceMxn: number | null
  photos: ListingPhotoAsset[]
  city: string | null
  state: string | null
  contactWhatsapp: string | null
  notes: string | null
  status: ListingStatus
  expiresAt: string
  soldAt: string | null
  photosDeletedAt: string | null
  createdAt: string
}

export type NewListing = {
  id: string
  userId: string
  cardId: string
  cardName: string
  setName: string | null
  localId: string | null
  officialImageUrl: string | null
  binderCardId: string | null
  language: CardLanguage
  condition: CardCondition
  variant: string
  listingType: ListingType
  priceMxn: number | null
  photos: ListingPhotoAsset[]
  city: string | null
  state: string | null
  contactWhatsapp: string | null
  notes: string | null
  countryCode?: string
}

export type MarketBrowseFilter = {
  mineUserId: string | null
  cardId: string | null
  text: string
  listingType: 'all' | ListingType
  condition: CardCondition | 'all'
  language: CardLanguage | 'all'
  countryCode: string
}

export type SellerSnippet = {
  username: string | null
  avatarUrl: string | null
  tradeCount: number
}

const LISTING_COLUMNS =
  'id,user_id,card_id,card_name,set_name,local_id,official_image_url,binder_card_id,language,condition,variant,listing_type,price_mxn,photos,city,state,contact_whatsapp,notes,status,expires_at,sold_at,photos_deleted_at,created_at'

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value)
    return Number.isFinite(numeric) ? numeric : null
  }
  return null
}

function asLanguage(value: unknown): CardLanguage {
  if (value === 'EN' || value === 'JP') return value
  return 'ES-LATAM'
}

function asCondition(value: unknown): CardCondition {
  if (value === 'LP' || value === 'MP' || value === 'HP' || value === 'DMG') return value
  return 'NM'
}

function asListingType(value: unknown): ListingType {
  if (value === 'trade' || value === 'both') return value
  return 'sale'
}

function asStatus(value: unknown): ListingStatus {
  if (value === 'sold' || value === 'expired' || value === 'paused') return value
  return 'active'
}

function mapPhotos(value: unknown): ListingPhotoAsset[] {
  if (!Array.isArray(value)) return []
  const photos: ListingPhotoAsset[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const fullPath = typeof row.fullPath === 'string' ? row.fullPath : ''
    const thumbPath = typeof row.thumbPath === 'string' ? row.thumbPath : ''
    const fullUrl = typeof row.fullUrl === 'string' ? row.fullUrl : ''
    const thumbUrl = typeof row.thumbUrl === 'string' ? row.thumbUrl : ''
    if (!fullPath && !thumbPath && !fullUrl && !thumbUrl) continue
    photos.push({
      fullPath,
      thumbPath,
      fullUrl,
      thumbUrl,
      provider: row.provider === 'r2' ? 'r2' : 'supabase',
    })
  }
  return photos
}

function mapListing(row: Record<string, unknown>): MarketListing {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    cardId: String(row.card_id),
    cardName: String(row.card_name),
    setName: typeof row.set_name === 'string' ? row.set_name : null,
    localId: typeof row.local_id === 'string' ? row.local_id : null,
    officialImageUrl: typeof row.official_image_url === 'string' ? row.official_image_url : null,
    binderCardId: typeof row.binder_card_id === 'string' ? row.binder_card_id : null,
    language: asLanguage(row.language),
    condition: asCondition(row.condition),
    variant: typeof row.variant === 'string' && row.variant.trim() ? row.variant : 'normal',
    listingType: asListingType(row.listing_type),
    priceMxn: asNumber(row.price_mxn),
    photos: mapPhotos(row.photos),
    city: typeof row.city === 'string' ? row.city : null,
    state: typeof row.state === 'string' ? row.state : null,
    contactWhatsapp: typeof row.contact_whatsapp === 'string' ? row.contact_whatsapp : null,
    notes: typeof row.notes === 'string' ? row.notes : null,
    status: asStatus(row.status),
    expiresAt: String(row.expires_at),
    soldAt: typeof row.sold_at === 'string' ? row.sold_at : null,
    photosDeletedAt: typeof row.photos_deleted_at === 'string' ? row.photos_deleted_at : null,
    createdAt: String(row.created_at),
  }
}

function failure(error: { message: string; code?: string }): Error {
  if (error.code === '42501') return new Error('Solo los vendedores verificados pueden publicar o editar publicaciones.')
  if (error.code === '23514' || error.message.includes('publicaciones activas')) {
    return new Error(`Puedes tener hasta ${FREE_ACTIVE_LISTING_LIMIT} publicaciones activas en la cuenta gratuita.`)
  }
  if (error.code === 'PGRST205' || error.message.includes('schema cache')) {
    return new Error('Falta aplicar la migración 007 en Supabase.')
  }
  return new Error(error.message)
}

function likeTerm(value: string): string {
  return `%${value.replace(/[%_\\]/g, '').trim()}%`
}

export async function getCardMarketSummary(cardId: string, countryCode = 'MX'): Promise<MarketSummary> {
  const cacheKey = `${cardId}:${countryCode}`
  const cached = marketSummaryMemory.get(cacheKey)
  if (cached) return cached
  return dedupe(`market-summary:${cacheKey}`, async () => {
    const hit = marketSummaryMemory.get(cacheKey)
    if (hit) return hit
    const { data, error } = await supabase.rpc('get_card_market_summary', {
      p_card_id: cardId,
      p_country_code: countryCode,
    })
    if (error) throw new Error(error.message)
    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : null
    const summary = {
      activeCount: Math.max(0, Math.trunc(asNumber(row?.active_count) ?? 0)),
      minPriceMxn: asNumber(row?.min_price_mxn),
    }
    marketSummaryMemory.set(cacheKey, summary)
    return summary
  })
}

export async function listMarketListings(filter: MarketBrowseFilter): Promise<MarketListing[]> {
  let query = supabase.from('market_listings').select(LISTING_COLUMNS).eq('country_code', filter.countryCode || 'MX')
  if (filter.mineUserId) {
    query = query.eq('user_id', filter.mineUserId)
  } else {
    query = query.eq('status', 'active').gt('expires_at', new Date().toISOString())
  }
  if (filter.cardId) query = query.eq('card_id', filter.cardId)
  const text = filter.text.trim()
  if (text) query = query.ilike('card_name', likeTerm(text))
  if (filter.condition !== 'all') query = query.eq('condition', filter.condition)
  if (filter.language !== 'all') query = query.eq('language', filter.language)
  if (filter.listingType === 'sale') query = query.in('listing_type', ['sale', 'both'])
  else if (filter.listingType === 'trade') query = query.in('listing_type', ['trade', 'both'])
  else if (filter.listingType === 'both') query = query.eq('listing_type', 'both')

  const { data, error } = await query.order('created_at', { ascending: false }).limit(80)
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapListing(row as Record<string, unknown>))
}

/** Si la consulta falla responde `false`: nadie publica por un error de red. */
export async function isVerifiedSeller(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').select('is_verified_seller').eq('id', userId).maybeSingle()
  if (error) return false
  return (data as { is_verified_seller?: boolean } | null)?.is_verified_seller === true
}

export async function createListing(input: NewListing): Promise<void> {
  const { error } = await supabase.from('market_listings').insert({
    id: input.id,
    user_id: input.userId,
    card_id: input.cardId,
    card_name: input.cardName,
    set_name: input.setName,
    local_id: input.localId,
    official_image_url: input.officialImageUrl,
    binder_card_id: input.binderCardId,
    language: input.language,
    condition: input.condition,
    variant: input.variant.trim() || 'normal',
    listing_type: input.listingType,
    price_mxn: input.priceMxn,
    photos: input.photos,
    city: input.city,
    state: input.state,
    contact_whatsapp: input.contactWhatsapp,
    notes: input.notes,
    status: 'active',
    country_code: input.countryCode ?? readStoredCountry()?.code ?? 'MX',
  })
  if (error) throw failure(error)
}

export async function pauseListing(id: string): Promise<void> {
  const { error } = await supabase.from('market_listings').update({ status: 'paused' }).eq('id', id)
  if (error) throw failure(error)
}

export async function renewListing(id: string): Promise<void> {
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
  const { error } = await supabase
    .from('market_listings')
    .update({ status: 'active', expires_at: expires })
    .eq('id', id)
  if (error) throw failure(error)
}

/**
 * Marca la publicación como vendida y borra las fotos físicas.
 * El cron semanal (service_role) hace lo mismo con las vencidas:
 * `select public.purge_expired_listing_photos();`
 * Criterio: `expires_at < now() - interval '7 days'` y `photos_deleted_at is null`.
 * Se conserva `official_image_url` como respaldo visual.
 */
export async function markListingAsSold(listingId: string): Promise<void> {
  const { data, error } = await supabase
    .from('market_listings')
    .select(LISTING_COLUMNS)
    .eq('id', listingId)
    .maybeSingle()
  if (error) throw failure(error)
  if (!data) throw new Error('No encontré la publicación.')
  const listing = mapListing(data as Record<string, unknown>)
  if (listing.photos.length > 0) await deleteListingPhotos(listing.photos)
  const now = new Date().toISOString()
  const { error: updateError } = await supabase
    .from('market_listings')
    .update({
      status: 'sold',
      sold_at: now,
      photos: [],
      photos_deleted_at: now,
    })
    .eq('id', listingId)
  if (updateError) throw failure(updateError)
}

export async function getSellerSnippet(userId: string): Promise<SellerSnippet> {
  const [profileResult, countResult] = await Promise.all([
    supabase.from('profiles').select('username,avatar_url').eq('id', userId).maybeSingle(),
    supabase.rpc('get_seller_trade_count', { p_user_id: userId }),
  ])
  if (profileResult.error) throw new Error(profileResult.error.message)
  if (countResult.error) throw new Error(countResult.error.message)
  const profile = profileResult.data as { username?: string | null; avatar_url?: string | null } | null
  return {
    username: profile?.username?.trim() || null,
    avatarUrl: profile?.avatar_url?.trim() || null,
    tradeCount: Math.max(0, Math.trunc(asNumber(countResult.data) ?? 0)),
  }
}
