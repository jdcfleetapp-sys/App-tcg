import type { ListingCategory, ListingInput, ListingStatus, MarketListing } from '@kardexia/shared'
import type { CardCondition, CardLanguage } from '../engine/priceEngine'
import { dedupe } from '../lib/inflight'
import { readStoredCountry } from '../lib/geo'
import { readAllRows } from '../lib/readAllRows'
import { supabase } from '../lib/supabase'
import { storeImageUrl, trustedAvatarUrl } from '../lib/trustedAvatar'
import { deleteListingPhotos, listingPhotosFrom, type ListingPhotoAsset } from './mediaStorage'

export const MARKET_AVAILABILITY = 'Solo disponible en México (MXN)'

/** Igual que `free_active_limit` en `enforce_free_listing_cap()`. Sube ambos para Plan PRO. */
export const FREE_ACTIVE_LISTING_LIMIT = 15

/** Igual que `apply_listing_rules()` en `021_seller_listings.sql`, que impone el máximo. */
export const LISTING_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

export const SEALED_TYPES = ['ETB', 'Booster Box', 'Booster Bundle', 'UPC', 'Tin / Colección', 'Blister', 'Mystery Box', 'Otro'] as const
export const DESCRIPTION_MAX = 400
export const LISTING_GRADERS = ['PSA', 'BGS', 'CGC', 'TAG', 'SGC', 'Otra'] as const
export const LISTING_GRADES = ['10 Black Label', '10', '9.5', '9', '8.5', '8', '7', '6', '5', '4', '3', '2', '1'] as const

export type { ListingCategory, ListingInput, ListingStatus, MarketListing } from '@kardexia/shared'

export type MarketSummary = {
  activeCount: number
  minPriceMxn: number | null
}

const marketSummaryMemory = new Map<string, MarketSummary>()

export type MarketBrowseFilter = {
  category: ListingCategory
  cardId?: string | null
  countryCode: string
}

const LISTING_COLUMNS =
  'id,user_id,category,card_id,card_name,set_name,local_id,official_image_url,binder_card_id,language,condition,variant,is_graded,grading_company,grade,sealed_type,pack_count,description,delivery_personal,delivery_shipping,delivery_pickup,price_mxn,stock,purchase_url,photos,store_name,city,state,contact_whatsapp,status,expires_at,created_at,seller:profiles!market_listings_user_id_fkey(store_slug,avatar_url,store_logo_url)'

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

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function asStatus(value: unknown): ListingStatus {
  if (value === 'sold' || value === 'expired' || value === 'paused') return value
  return 'active'
}

function mapListing(row: Record<string, unknown>): MarketListing {
  const seller = (Array.isArray(row.seller) ? row.seller[0] : row.seller) as Record<string, unknown> | null | undefined
  const isGraded = row.is_graded === true
  const category: ListingCategory = row.category === 'sealed' ? 'sealed' : 'card'
  return {
    id: String(row.id),
    userId: String(row.user_id),
    category,
    title: String(row.card_name),
    cardId: asText(row.card_id),
    setName: asText(row.set_name),
    localId: asText(row.local_id),
    officialImageUrl: asText(row.official_image_url),
    binderCardId: asText(row.binder_card_id),
    language: asLanguage(row.language),
    condition: category === 'sealed' || isGraded ? null : asCondition(row.condition),
    variant: asText(row.variant) ?? 'normal',
    isGraded,
    gradingCompany: asText(row.grading_company),
    grade: asText(row.grade),
    sealedType: asText(row.sealed_type),
    packCount: asNumber(row.pack_count) || null,
    description: asText(row.description),
    deliveryPersonal: row.delivery_personal === true,
    deliveryShipping: row.delivery_shipping === true,
    deliveryPickup: row.delivery_pickup === true,
    priceMxn: asNumber(row.price_mxn),
    stock: Math.max(1, Math.trunc(asNumber(row.stock) ?? 1)),
    purchaseUrl: asText(row.purchase_url),
    photos: listingPhotosFrom(row.photos),
    storeName: asText(row.store_name) ?? 'Vendedor verificado',
    storeSlug: asText(seller?.store_slug),
    storePhotoUrl: storeImageUrl(seller?.store_logo_url) ?? trustedAvatarUrl(seller?.avatar_url),
    city: asText(row.city),
    state: asText(row.state),
    contactWhatsapp: asText(row.contact_whatsapp),
    status: asStatus(row.status),
    expiresAt: String(row.expires_at),
    createdAt: String(row.created_at),
  }
}

function failure(error: { message: string; code?: string }): Error {
  if (error.code === '42501') return new Error('Solo los vendedores verificados pueden publicar o editar publicaciones.')
  if (error.code === '23514') return new Error('Revisa los datos: alguno no tiene el formato esperado.')
  if (error.code === 'PGRST205' || error.message.includes('schema cache')) {
    return new Error('Mercado no está disponible por ahora. Inténtalo más tarde.')
  }
  return new Error(error.message)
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

/** Los buscadores filtran en el navegador, así que se traen todas hasta este máximo. */
const MARKET_ROWS_MAX = 500
/** Ids por consulta, para que la URL no crezca de más. */
const CARD_BATCH = 60

/** Publicaciones que puede ver cualquiera: activas y vigentes. */
export async function listMarketListings(filter: MarketBrowseFilter): Promise<MarketListing[]> {
  let query = supabase
    .from('market_listings')
    .select(LISTING_COLUMNS)
    .eq('country_code', filter.countryCode || 'MX')
    .eq('category', filter.category)
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
  if (filter.cardId) query = query.eq('card_id', filter.cardId)

  const { data, error } = await query.order('created_at', { ascending: false }).limit(MARKET_ROWS_MAX)
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapListing(row as Record<string, unknown>))
}

export type CardOffer = { count: number; minPriceMxn: number }

/** Publicaciones activas y vigentes de otras personas para estas cartas: cuántas hay y desde qué precio. */
export async function listCardOffers(cardIds: string[], countryCode: string, userId: string): Promise<Map<string, CardOffer>> {
  const offers = new Map<string, CardOffer>()
  const unique = [...new Set(cardIds)]
  for (let start = 0; start < unique.length; start += CARD_BATCH) {
    const rows = await readAllRows((from, to) =>
      supabase
        .from('market_listings')
        .select('id,card_id,price_mxn')
        .eq('country_code', countryCode || 'MX')
        .eq('category', 'card')
        .eq('status', 'active')
        .gt('expires_at', new Date().toISOString())
        .neq('user_id', userId)
        .in('card_id', unique.slice(start, start + CARD_BATCH))
        .order('id', { ascending: true })
        .range(from, to),
    ).catch((error: { message: string; code?: string }) => {
      throw failure(error)
    })
    for (const row of rows) {
      const price = asNumber(row.price_mxn)
      if (typeof row.card_id !== 'string' || price == null) continue
      const offer = offers.get(row.card_id)
      offers.set(row.card_id, { count: (offer?.count ?? 0) + 1, minPriceMxn: Math.min(offer?.minPriceMxn ?? price, price) })
    }
  }
  return offers
}

/** Catálogo público de una tienda verificada: cartas y sellado, activas y vigentes. Funciona sin sesión. */
export async function listStoreListings(slug: string): Promise<MarketListing[]> {
  const { data, error } = await supabase.rpc('get_store_listings', { p_slug: slug })
  if (error) throw failure(error)
  return ((data ?? []) as Record<string, unknown>[]).map(mapListing)
}

/** Todas las del vendedor, también pausadas y vencidas. */
export async function listMyListings(userId: string): Promise<MarketListing[]> {
  const { data, error } = await supabase
    .from('market_listings')
    .select(LISTING_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(300)
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapListing(row as Record<string, unknown>))
}

/** Vendedor verificado o admin, según la base. Si la consulta falla responde `false`: nadie publica por un error de red. */
export async function canPublishListings(): Promise<boolean> {
  const { data, error } = await supabase.rpc('can_publish_listings')
  return !error && data === true
}

function toRow(input: ListingInput) {
  return {
    category: input.category,
    card_id: input.cardId,
    card_name: input.title.trim(),
    set_name: input.setName,
    local_id: input.localId,
    official_image_url: input.officialImageUrl,
    binder_card_id: input.binderCardId,
    language: input.language,
    condition: input.condition,
    variant: input.variant.trim() || 'normal',
    is_graded: input.isGraded,
    grading_company: input.gradingCompany,
    grade: input.grade,
    sealed_type: input.sealedType,
    pack_count: input.packCount,
    description: input.description,
    listing_type: 'sale',
    price_mxn: input.priceMxn,
    stock: input.stock,
    purchase_url: input.purchaseUrl,
    photos: input.photos,
    state: input.state,
    city: input.city,
    delivery_personal: input.deliveryPersonal,
    delivery_shipping: input.deliveryShipping,
    delivery_pickup: input.deliveryPickup,
  }
}

function countryCode(): string {
  return readStoredCountry()?.code ?? 'MX'
}

export async function createListing(input: ListingInput): Promise<void> {
  const { error } = await supabase
    .from('market_listings')
    .insert({ id: input.id, user_id: input.userId, status: 'active', country_code: countryCode(), ...toRow(input) })
  if (error) throw failure(error)
  marketSummaryMemory.clear()
}

/** Guarda la edición y borra del Storage las fotos que ya no se usan. */
export async function updateListing(input: ListingInput, previous: ListingPhotoAsset[]): Promise<void> {
  const { error } = await supabase.from('market_listings').update(toRow(input)).eq('id', input.id)
  if (error) throw failure(error)
  marketSummaryMemory.clear()
  const kept = new Set(input.photos.map((photo) => photo.fullPath))
  await deleteListingPhotos(previous.filter((photo) => !kept.has(photo.fullPath))).catch(() => undefined)
}

export async function setListingPaused(id: string, paused: boolean): Promise<void> {
  const { error } = await supabase
    .from('market_listings')
    .update({ status: paused ? 'paused' : 'active' })
    .eq('id', id)
  if (error) throw failure(error)
  marketSummaryMemory.clear()
}

/** La reactiva con 14 días completos desde hoy. */
export async function renewListing(id: string): Promise<void> {
  const { error } = await supabase
    .from('market_listings')
    .update({ status: 'active', expires_at: new Date(Date.now() + LISTING_DAYS * DAY_MS).toISOString() })
    .eq('id', id)
  if (error) throw failure(error)
  marketSummaryMemory.clear()
}

function renewedExpiry(): string {
  return new Date(Date.now() + LISTING_DAYS * DAY_MS).toISOString()
}

/** Misma escritura que la acción individual, en un solo update. RLS y el tope siguen en la base. */
export async function setListingsPaused(userId: string, ids: string[], paused: boolean): Promise<string[]> {
  if (ids.length === 0) return []
  const { data, error } = await supabase
    .from('market_listings')
    .update({ status: paused ? 'paused' : 'active' })
    .eq('user_id', userId)
    .in('id', ids)
    .select('id')
  if (error) throw failure(error)
  marketSummaryMemory.clear()
  return (data ?? []).map((row) => String((row as { id: string }).id))
}

export async function renewListings(userId: string, ids: string[]): Promise<string[]> {
  if (ids.length === 0) return []
  const { data, error } = await supabase
    .from('market_listings')
    .update({ status: 'active', expires_at: renewedExpiry() })
    .eq('user_id', userId)
    .in('id', ids)
    .select('id')
  if (error) throw failure(error)
  marketSummaryMemory.clear()
  return (data ?? []).map((row) => String((row as { id: string }).id))
}

/** Primero las fotos: si algo falla, la publicación sigue ahí para reintentar y nada queda ocupando espacio. */
export async function deleteListing(listing: MarketListing): Promise<void> {
  await deleteListingPhotos(listing.photos)
  const { error } = await supabase.from('market_listings').delete().eq('id', listing.id)
  if (error) throw failure(error)
  marketSummaryMemory.clear()
}

/**
 * Borra fotos y luego las filas. Si las fotos de una fallan, esa publicación se queda
 * para reintentar; el resto sí se elimina.
 */
export async function deleteListings(userId: string, listings: MarketListing[]): Promise<string[]> {
  const ready: string[] = []
  for (const listing of listings) {
    try {
      await deleteListingPhotos(listing.photos)
      ready.push(listing.id)
    } catch {
      // La fila sigue: sin fotos borradas no se pierde el reintento.
    }
  }
  if (ready.length === 0) return []
  const { data, error } = await supabase.from('market_listings').delete().eq('user_id', userId).in('id', ready).select('id')
  if (error) throw failure(error)
  marketSummaryMemory.clear()
  return (data ?? []).map((row) => String((row as { id: string }).id))
}

export type ListingState = 'active' | 'soon' | 'paused' | 'expired'

export function listingState(listing: MarketListing): { state: ListingState; days: number } {
  // Si el reloj del equipo va atrasado respecto al del servidor, una recién publicada parecería durar un día más.
  const days = Math.min(Math.ceil((Date.parse(listing.expiresAt) - Date.now()) / DAY_MS), LISTING_DAYS)
  if (!(days > 0) || listing.status === 'expired' || listing.status === 'sold') return { state: 'expired', days: 0 }
  if (listing.status === 'paused') return { state: 'paused', days }
  return { state: days <= 3 ? 'soon' : 'active', days }
}
