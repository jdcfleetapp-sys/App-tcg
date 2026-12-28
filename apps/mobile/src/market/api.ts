import {
  listingPhotosFrom,
  type ListingCategory,
  type ListingInput,
  type ListingStatus,
  type MarketListing,
  type PublicStore,
  type SealedFulfillment,
  type SealedProduct,
  type StoreSummary,
} from '@kardexia/shared'
import { inferSealedLanguage } from '@kardexia/shared/market/sealedLanguage'
import type { CardCondition, CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { readAllRows } from '@kardexia/shared/lib/readAllRows'
import * as Crypto from 'expo-crypto'
import { normalizeSupabaseUrl } from '../lib/publicEnv'
import { supabase } from '../lib/supabase'
import { compressAvatar } from './listingPhotos'
import { storeDetailsWithWhatsapp, type StoreContact } from './storeContact'

export const MARKET_AVAILABILITY = 'Solo disponible en México (MXN)'
export const FREE_ACTIVE_LISTING_LIMIT = 15
export const LISTING_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000
const MARKET_ROWS_MAX = 500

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

function publicPhoto(path: string): string {
  return supabase.storage.from('listing-photos').getPublicUrl(path).data.publicUrl
}

function trustedHttps(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' || url.username || url.password) return null
    if (url.hostname.endsWith('.googleusercontent.com')) return url.href
    const project = normalizeSupabaseUrl(process.env.EXPO_PUBLIC_SUPABASE_URL)
    if (project && url.origin === new URL(project).origin && url.pathname.startsWith('/storage/v1/object/public/')) return url.href
    return null
  } catch {
    return null
  }
}

export function mapListing(row: Record<string, unknown>): MarketListing {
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
    photos: listingPhotosFrom(row.photos, publicPhoto),
    storeName: asText(row.store_name) ?? 'Vendedor verificado',
    storeSlug: asText(seller?.store_slug),
    storePhotoUrl: trustedHttps(seller?.store_logo_url) ?? trustedHttps(seller?.avatar_url),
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
  if (error.code === '23514') return new Error('Revisa los datos: la carta del catálogo, el nombre y un precio mayor que cero son obligatorios.')
  return new Error(error.message)
}

export async function listMarketListings(category: ListingCategory, countryCode = 'MX'): Promise<MarketListing[]> {
  const { data, error } = await supabase
    .from('market_listings')
    .select(LISTING_COLUMNS)
    .eq('country_code', countryCode || 'MX')
    .eq('category', category)
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(MARKET_ROWS_MAX)
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapListing(row as Record<string, unknown>))
}

const LISTING_COLUMNS_PLAIN = LISTING_COLUMNS.replace(',seller:profiles!market_listings_user_id_fkey(store_slug,avatar_url,store_logo_url)', '')

/** Publicaciones del vendedor: activas, pausadas, vencidas y vendidas. */
export async function listMyListings(userId: string): Promise<MarketListing[]> {
  const joined = await supabase.from('market_listings').select(LISTING_COLUMNS).eq('user_id', userId).order('created_at', { ascending: false }).limit(300)
  if (!joined.error) return (joined.data ?? []).map((row) => mapListing(row as unknown as Record<string, unknown>))
  const plain = await supabase.from('market_listings').select(LISTING_COLUMNS_PLAIN).eq('user_id', userId).order('created_at', { ascending: false }).limit(300)
  if (plain.error) throw failure(plain.error)
  return (plain.data ?? []).map((row) => mapListing(row as unknown as Record<string, unknown>))
}

export async function listStoreListings(slug: string): Promise<MarketListing[]> {
  const { data, error } = await supabase.rpc('get_store_listings', { p_slug: slug })
  if (error) throw failure(error)
  return ((data ?? []) as Record<string, unknown>[]).map(mapListing)
}

export async function canPublishListings(): Promise<boolean> {
  const { data, error } = await supabase.rpc('can_publish_listings')
  if (error) throw new Error('No pude cargar tu tienda. Revisa tu conexión e inténtalo otra vez.')
  return data === true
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

export async function createListing(input: ListingInput, countryCode = 'MX'): Promise<void> {
  const { error } = await supabase.from('market_listings').insert({ id: input.id, user_id: input.userId, status: 'active', country_code: countryCode, ...toRow(input) })
  if (error) throw failure(error)
}

export async function updateListingPrice(id: string, priceMxn: number | null, stock: number): Promise<void> {
  const { error } = await supabase.from('market_listings').update({ price_mxn: priceMxn, stock: Math.max(1, Math.trunc(stock)) }).eq('id', id)
  if (error) throw failure(error)
}

export async function setListingPaused(id: string, paused: boolean): Promise<void> {
  const { error } = await supabase.from('market_listings').update({ status: paused ? 'paused' : 'active' }).eq('id', id)
  if (error) throw failure(error)
}

export async function deleteListing(listing: MarketListing): Promise<void> {
  const paths = listing.photos.flatMap((photo) => [photo.fullPath, photo.thumbPath]).filter(Boolean)
  if (paths.length > 0) {
    const removed = await supabase.storage.from('listing-photos').remove(paths)
    if (removed.error) throw new Error('No pude borrar las fotos. Intenta otra vez.')
  }
  const { error } = await supabase.from('market_listings').delete().eq('id', listing.id)
  if (error) throw failure(error)
}

export async function renewListing(id: string): Promise<void> {
  const { error } = await supabase
    .from('market_listings')
    .update({ status: 'active', expires_at: new Date(Date.now() + LISTING_DAYS * DAY_MS).toISOString() })
    .eq('id', id)
  if (error) throw failure(error)
}

function asFulfillment(value: unknown): SealedFulfillment | null {
  if (value === 'full' || value === 'official_store' || value === 'amazon_mx' || value === 'third_party') return value
  return null
}

export async function listSealedProducts(countryCode = 'MX'): Promise<SealedProduct[]> {
  const { data, error } = await supabase
    .from('sealed_products')
    .select(
      'id, set_name, product_name, product_type, language, packs_count, msrp_mxn, best_price_mxn, store_name, affiliate_url, image_url, country_code, priority, in_stock, updated_at, seller_badge, fulfillment_type, release_date, restocked_at',
    )
    .eq('country_code', countryCode)
    .order('updated_at', { ascending: false })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    setName: String(row.set_name ?? ''),
    productName: String(row.product_name ?? ''),
    productType: String(row.product_type ?? 'Otro'),
    language: inferSealedLanguage(String(row.product_name ?? ''), String(row.language ?? 'ES-LATAM')),
    packsCount: asNumber(row.packs_count),
    msrpMxn: asNumber(row.msrp_mxn),
    bestPriceMxn: asNumber(row.best_price_mxn),
    storeName: asText(row.store_name),
    affiliateUrl: typeof row.affiliate_url === 'string' && /^https:\/\//i.test(row.affiliate_url) ? row.affiliate_url : null,
    imageUrl: asText(row.image_url),
    countryCode: String(row.country_code ?? countryCode),
    priority: row.priority === 'hot' ? 'hot' : 'normal',
    inStock: row.in_stock === true,
    updatedAt: String(row.updated_at ?? ''),
    sellerBadge: asText(row.seller_badge),
    fulfillmentType: asFulfillment(row.fulfillment_type),
    releaseDate: asText(row.release_date),
    restockedAt: asText(row.restocked_at),
  }))
}

export async function listStores(): Promise<StoreSummary[]> {
  const rows = await readAllRows((from, to) => supabase.rpc('list_stores').order('seller_id', { ascending: true }).range(from, to))
  return rows.map((row) => ({
    sellerId: String(row.seller_id),
    slug: asText(row.store_slug) ?? '',
    name: asText(row.store_name) ?? 'Vendedor verificado',
    photoUrl: trustedHttps(row.store_logo_url) ?? trustedHttps(row.avatar_url),
    city: asText(row.city) ?? '',
    state: asText(row.state) ?? '',
    ships: row.ships === true,
    meetsInPerson: row.meets_in_person === true,
    listings: Number(row.active_listings) || 0,
    lastListingAt: asText(row.last_listing_at),
  }))
}

export async function getStore(slug: string): Promise<PublicStore | null> {
  const { data, error } = await supabase.rpc('get_store', { p_slug: slug })
  if (error) throw new Error('No pude abrir la tienda. Revisa tu conexión e intenta otra vez.')
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined
  if (!row?.seller_id) return null
  const type = row.store_type
  return {
    sellerId: String(row.seller_id),
    slug: asText(row.store_slug) ?? '',
    name: asText(row.store_name) ?? 'Vendedor verificado',
    type: type === 'physical' || type === 'online' || type === 'both' ? type : 'individual',
    photoUrl: trustedHttps(row.store_logo_url) ?? trustedHttps(row.avatar_url),
    bannerUrl: trustedHttps(row.store_banner_url),
    about: asText(row.about) ?? '',
    city: asText(row.city) ?? '',
    state: asText(row.state) ?? '',
    ships: row.ships === true,
    meetsInPerson: row.meets_in_person === true,
    whatsapp: asText(row.whatsapp) ?? '',
    facebookUrl: asText(row.facebook_url) ?? '',
    instagramUrl: asText(row.instagram_url) ?? '',
    websiteUrl: asText(row.website_url) ?? '',
  }
}

const SEEN = new Set<string>()

export function trackListingEvent(listingId: string, event: 'view' | 'whatsapp' | 'link'): void {
  const key = `${event}:${listingId}`
  if (SEEN.has(key)) return
  SEEN.add(key)
  void supabase.rpc('track_listing_event', { p_listing_id: listingId, p_event: event }).then(({ error }) => {
    if (error) SEEN.delete(key)
  })
}

export async function getSellerStatsSummary(): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.rpc('get_seller_stats_summary', { p_days: 30 })
  if (error) throw new Error(error.message)
  return (data ?? {}) as Record<string, unknown>
}

export type MyProfile = {
  displayName: string | null
  avatarUrl: string | null
  personalAvatarUrl: string | null
  isVerifiedSeller: boolean
  storeSlug: string | null
}

export async function getMyProfile(userId: string): Promise<MyProfile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, avatar_url, is_verified_seller, store_slug, store_logo_url')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  const row = (data ?? {}) as Record<string, unknown>
  const personalAvatarUrl = trustedHttps(row.avatar_url)
  return {
    displayName: asText(row.display_name),
    avatarUrl: trustedHttps(row.store_logo_url) ?? personalAvatarUrl,
    personalAvatarUrl,
    isVerifiedSeller: row.is_verified_seller === true,
    storeSlug: asText(row.store_slug),
  }
}

export async function saveDisplayName(userId: string, name: string | null): Promise<void> {
  const { error } = await supabase.from('profiles').update({ display_name: name }).eq('id', userId)
  if (error) throw new Error(error.message)
}

export async function saveAvatarUrl(userId: string, url: string | null): Promise<void> {
  const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', userId)
  if (error) throw new Error(error.message)
}

export async function getStoreContact(userId: string): Promise<StoreContact> {
  const { data, error } = await supabase.from('seller_applications').select('status,contact_whatsapp,website_url').eq('user_id', userId).maybeSingle()
  if (error) throw new Error(error.message)
  const row = data as Record<string, unknown> | null
  return {
    whatsapp: asText(row?.contact_whatsapp) ?? '',
    website: asText(row?.website_url) ?? '',
    registered: row?.status === 'approved',
  }
}

/** La tabla es de solo lectura para la app: se guarda con la misma función que `Datos de tienda` en la web. */
export async function saveStoreWhatsapp(userId: string, digits: string): Promise<void> {
  const { data, error } = await supabase
    .from('seller_applications')
    .select('seller_type,store_name,city,state,address,ships,meets_in_person,facebook_url,instagram_url,website_url,photo_paths,about')
    .eq('user_id', userId)
    .eq('status', 'approved')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error('Tu cuenta todavía no tiene datos de tienda.')
  const saved = await supabase.rpc('update_seller_details', { p_data: storeDetailsWithWhatsapp(data as Record<string, unknown>, digits) })
  if (saved.error) throw new Error(saved.error.message)
}

export async function uploadAvatar(userId: string, uri: string): Promise<string> {
  const webp = await compressAvatar(uri)
  const path = `${userId}/${Crypto.randomUUID()}.webp`
  const bucket = supabase.storage.from('avatars')
  const response = await fetch(webp)
  const { error } = await bucket.upload(path, await response.arrayBuffer(), { contentType: 'image/webp', cacheControl: '31536000', upsert: false })
  if (error) throw new Error('No pude subir la foto. Intenta otra vez.')
  const url = bucket.getPublicUrl(path).data.publicUrl
  await saveAvatarUrl(userId, url)
  return url
}

export async function isAdminAccount(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) throw new Error('No pude revisar tu acceso.')
  return data === true
}

export async function isCardWatched(cardId: string): Promise<boolean> {
  const { data, error } = await supabase.from('user_watchlist').select('card_id').eq('card_id', cardId).maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean(data)
}

/** Seguir o dejar de seguir una carta. Seguir dos veces la misma no es un error. */
export async function setCardWatched(userId: string, cardId: string, watched: boolean): Promise<void> {
  const table = supabase.from('user_watchlist')
  const { error } = watched ? await table.insert({ user_id: userId, card_id: cardId }) : await table.delete().eq('card_id', cardId)
  if (error && error.code !== '23505') throw new Error(error.message)
}

export async function listWatchedCardIds(): Promise<string[]> {
  const rows = await readAllRows((from, to) =>
    supabase.from('user_watchlist').select('card_id').order('created_at', { ascending: false }).order('card_id', { ascending: true }).range(from, to),
  )
  return rows.map((row) => String(row.card_id))
}
