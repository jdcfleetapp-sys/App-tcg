import type { CardCondition, CardLanguage } from '../engine/priceEngine'
import { dedupe } from '../lib/inflight'
import { readStoredCountry } from '../lib/geo'
import { supabase } from '../lib/supabase'
import { deleteListingPhotos, listingPhotoFromPaths, type ListingPhotoAsset } from './mediaStorage'

export const MARKET_AVAILABILITY = 'Disponible actualmente solo en México (MXN)'

/** Igual que `free_active_limit` en `enforce_free_listing_cap()`. Sube ambos para Plan PRO. */
export const FREE_ACTIVE_LISTING_LIMIT = 15

/** Igual que `apply_listing_rules()` en `021_seller_listings.sql`, que impone el máximo. */
export const LISTING_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

export const SEALED_TYPES = ['ETB', 'Booster Box', 'Booster Bundle', 'UPC', 'Tin / Colección', 'Blister', 'Mystery Box', 'Otro'] as const
export const DESCRIPTION_MAX = 400
export const LISTING_GRADERS = ['PSA', 'BGS', 'CGC', 'TAG', 'SGC', 'Otra'] as const
export const LISTING_GRADES = ['10 Black Label', '10', '9.5', '9', '8.5', '8', '7', '6', '5', '4', '3', '2', '1'] as const

export type ListingCategory = 'card' | 'sealed'
export type ListingStatus = 'active' | 'sold' | 'expired' | 'paused'

export type MarketSummary = {
  activeCount: number
  minPriceMxn: number | null
}

const marketSummaryMemory = new Map<string, MarketSummary>()

/** Lo que escribe el vendedor. Tienda, ciudad, WhatsApp y vigencia los pone la base. */
export type ListingInput = {
  id: string
  userId: string
  category: ListingCategory
  /** Nombre de la carta o título del producto sellado. */
  title: string
  cardId: string | null
  setName: string | null
  localId: string | null
  officialImageUrl: string | null
  binderCardId: string | null
  language: CardLanguage
  /** null en gradeadas y sellado. */
  condition: CardCondition | null
  variant: string
  isGraded: boolean
  gradingCompany: string | null
  grade: string | null
  sealedType: string | null
  /** Solo sellado. null: no se muestra cantidad ni precio por sobre. */
  packCount: number | null
  description: string | null
  priceMxn: number | null
  stock: number
  purchaseUrl: string | null
  photos: ListingPhotoAsset[]
}

export type MarketListing = ListingInput & {
  storeName: string
  /** null si la cuenta no tiene página de tienda. */
  storeSlug: string | null
  city: string | null
  state: string | null
  contactWhatsapp: string | null
  ships: boolean
  meetsInPerson: boolean
  status: ListingStatus
  expiresAt: string
  createdAt: string
}

export type MarketBrowseFilter = {
  category: ListingCategory
  cardId?: string | null
  text?: string
  condition?: CardCondition | 'graded' | 'all'
  language?: CardLanguage | 'all'
  countryCode: string
}

const LISTING_COLUMNS =
  'id,user_id,category,card_id,card_name,set_name,local_id,official_image_url,binder_card_id,language,condition,variant,is_graded,grading_company,grade,sealed_type,pack_count,description,ships,meets_in_person,price_mxn,stock,purchase_url,photos,store_name,city,state,contact_whatsapp,status,expires_at,created_at,seller:profiles!market_listings_user_id_fkey(store_slug)'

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
    if (row.provider === 'r2') photos.push({ fullPath, thumbPath, fullUrl, thumbUrl, provider: 'r2' })
    else photos.push(listingPhotoFromPaths(fullPath, thumbPath))
  }
  return photos
}

function mapListing(row: Record<string, unknown>): MarketListing {
  const seller = (Array.isArray(row.seller) ? row.seller[0] : row.seller) as { store_slug?: unknown } | null | undefined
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
    ships: row.ships === true,
    meetsInPerson: row.meets_in_person === true,
    priceMxn: asNumber(row.price_mxn),
    stock: Math.max(1, Math.trunc(asNumber(row.stock) ?? 1)),
    purchaseUrl: asText(row.purchase_url),
    photos: mapPhotos(row.photos),
    storeName: asText(row.store_name) ?? 'Vendedor verificado',
    storeSlug: asText(seller?.store_slug),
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
    return new Error('Falta aplicar la migración 023 en Supabase.')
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
  const text = filter.text?.trim()
  if (text) query = query.ilike('card_name', likeTerm(text))
  if (filter.condition === 'graded') query = query.eq('is_graded', true)
  else if (filter.condition && filter.condition !== 'all') query = query.eq('condition', filter.condition)
  if (filter.language && filter.language !== 'all') query = query.eq('language', filter.language)

  const { data, error } = await query.order('created_at', { ascending: false }).limit(80)
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapListing(row as Record<string, unknown>))
}

/** Catálogo público de una tienda: cartas y sellado, activas y vigentes. */
export async function listStoreListings(sellerId: string): Promise<MarketListing[]> {
  const { data, error } = await supabase
    .from('market_listings')
    .select(LISTING_COLUMNS)
    .eq('user_id', sellerId)
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapListing(row as Record<string, unknown>))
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

/** Primero las fotos: si algo falla, la publicación sigue ahí para reintentar y nada queda ocupando espacio. */
export async function deleteListing(listing: MarketListing): Promise<void> {
  await deleteListingPhotos(listing.photos)
  const { error } = await supabase.from('market_listings').delete().eq('id', listing.id)
  if (error) throw failure(error)
  marketSummaryMemory.clear()
}

export type ListingState = 'active' | 'soon' | 'paused' | 'expired'

export function listingState(listing: MarketListing): { state: ListingState; days: number } {
  const days = Math.ceil((Date.parse(listing.expiresAt) - Date.now()) / DAY_MS)
  if (!(days > 0) || listing.status === 'expired' || listing.status === 'sold') return { state: 'expired', days: 0 }
  if (listing.status === 'paused') return { state: 'paused', days }
  return { state: days <= 3 ? 'soon' : 'active', days }
}
