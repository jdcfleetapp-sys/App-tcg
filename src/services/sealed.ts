import { invokeFunction } from '../lib/invokeFunction'
import { supabase } from '../lib/supabase'
import { inferSealedLanguage } from '@kardexia/shared/market/sealedLanguage'

export type SealedPriority = 'hot' | 'normal'
export type SealedSource = 'all' | 'mercadolibre' | 'amazon'
export type SealedFulfillment = 'full' | 'official_store' | 'amazon_mx' | 'third_party'

export type SealedProduct = {
  id: string
  setName: string
  productName: string
  productType: string
  language: string
  packsCount: number | null
  msrpMxn: number | null
  bestPriceMxn: number | null
  storeName: string | null
  affiliateUrl: string | null
  imageUrl: string | null
  countryCode: string
  priority: SealedPriority
  inStock: boolean
  updatedAt: string
  sellerBadge: string | null
  fulfillmentType: SealedFulfillment | null
  releaseDate: string | null
  restockedAt: string | null
}

export type SealedWatchQuery = {
  id: string
  query: string
  source: SealedSource
  language: string
  minPricePerPackMxn: number
  maxPricePerPackMxn: number
  requireTrustedFulfillment: boolean
  priority: SealedPriority
  isActive: boolean
  createdAt: string
}

type SealedRow = {
  id: string
  set_name: string
  product_name: string
  product_type: string
  language: string
  packs_count: number | null
  msrp_mxn: number | string | null
  best_price_mxn: number | string | null
  store_name: string | null
  affiliate_url: string | null
  image_url: string | null
  country_code: string
  priority: string
  in_stock: boolean
  updated_at: string
  seller_badge: string | null
  fulfillment_type: string | null
  release_date: string | null
  restocked_at: string | null
}

type WatchQueryRow = {
  id: string
  query: string
  source: string
  language: string
  min_price_per_pack_mxn: number | string
  max_price_per_pack_mxn: number | string
  require_trusted_fulfillment: boolean
  priority: string
  is_active: boolean
  created_at: string
}

function asMoney(value: number | string | null): number | null {
  if (value == null || value === '') return null
  const amount = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(amount) ? amount : null
}

function asFulfillment(value: string | null): SealedFulfillment | null {
  if (value === 'full' || value === 'official_store' || value === 'amazon_mx' || value === 'third_party') return value
  return null
}

function asSource(value: string): SealedSource {
  if (value === 'mercadolibre' || value === 'amazon') return value
  return 'all'
}

function mapRow(row: SealedRow): SealedProduct {
  return {
    id: row.id,
    setName: row.set_name,
    productName: row.product_name,
    productType: row.product_type,
    language: inferSealedLanguage(row.product_name, row.language),
    packsCount: row.packs_count,
    msrpMxn: asMoney(row.msrp_mxn),
    bestPriceMxn: asMoney(row.best_price_mxn),
    storeName: row.store_name,
    affiliateUrl: /^https:\/\//i.test(row.affiliate_url ?? '') ? row.affiliate_url : null,
    imageUrl: row.image_url,
    countryCode: row.country_code,
    priority: row.priority === 'hot' ? 'hot' : 'normal',
    inStock: row.in_stock,
    updatedAt: row.updated_at,
    sellerBadge: row.seller_badge,
    fulfillmentType: asFulfillment(row.fulfillment_type),
    releaseDate: row.release_date,
    restockedAt: row.restocked_at,
  }
}

function mapQuery(row: WatchQueryRow): SealedWatchQuery {
  return {
    id: row.id,
    query: row.query,
    source: asSource(row.source),
    language: row.language,
    minPricePerPackMxn: asMoney(row.min_price_per_pack_mxn) ?? 75,
    maxPricePerPackMxn: asMoney(row.max_price_per_pack_mxn) ?? 165,
    requireTrustedFulfillment: row.require_trusted_fulfillment,
    priority: row.priority === 'hot' ? 'hot' : 'normal',
    isActive: row.is_active,
    createdAt: row.created_at,
  }
}

export async function listSealedProducts(countryCode: string): Promise<SealedProduct[]> {
  const { data, error } = await supabase
    .from('sealed_products')
    .select(
      'id, set_name, product_name, product_type, language, packs_count, msrp_mxn, best_price_mxn, store_name, affiliate_url, image_url, country_code, priority, in_stock, updated_at, seller_badge, fulfillment_type, release_date, restocked_at',
    )
    .eq('country_code', countryCode)
    .order('updated_at', { ascending: false })

  if (error) throw new Error(error.message)
  return ((data ?? []) as SealedRow[]).map(mapRow)
}

export async function listSealedWatchQueries(): Promise<SealedWatchQuery[]> {
  const { data, error } = await supabase
    .from('sealed_watch_queries')
    .select(
      'id, query, source, language, min_price_per_pack_mxn, max_price_per_pack_mxn, require_trusted_fulfillment, priority, is_active, created_at',
    )
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)
  return ((data ?? []) as WatchQueryRow[]).map(mapQuery)
}

export type WatchSealedInput = {
  productName: string
  setName: string
  productType: string
  language: string
  packsCount: number | null
  msrpMxn: number | null
  bestPriceMxn: number | null
  storeName: string
  affiliateUrl: string
  imageUrl: string
  priority: SealedPriority
  notifyTelegram: boolean
}

export async function watchSealedProduct(input: WatchSealedInput): Promise<{ id: string; notified: boolean }> {
  const { data, error } = await invokeFunction<{ id?: string; notified?: boolean; error?: string }>(
    'watch-sealed-product',
    input,
    15000,
  )
  if (error) throw error
  if (!data?.id) throw new Error(data?.error || 'No pude guardar el producto.')
  return { id: data.id, notified: data.notified === true }
}

export type WatchQueryInput = {
  query: string
  source: SealedSource
  language: string
  minPricePerPackMxn: number
  maxPricePerPackMxn: number
  requireTrustedFulfillment: boolean
  priority: SealedPriority
}

async function invokeWatchAction(body: Record<string, unknown>): Promise<void> {
  const { data, error } = await invokeFunction<{ id?: string; error?: string }>('watch-sealed-product', body, 15000)
  if (error) throw error
  if (data?.error) throw new Error(data.error)
}

export async function createSealedWatchQuery(input: WatchQueryInput): Promise<void> {
  await invokeWatchAction({ action: 'create-query', ...input })
}

export async function setSealedWatchQueryActive(id: string, isActive: boolean): Promise<void> {
  await invokeWatchAction({ action: isActive ? 'resume-query' : 'pause-query', id })
}

export async function deleteSealedWatchQuery(id: string): Promise<void> {
  await invokeWatchAction({ action: 'delete-query', id })
}

export type SealedScanResult = {
  checked: number
  updated: number
  alerted: number
  queries: number
  upserted: number
  skipped: number
  errors: string[]
}

export async function scanSealedDeals(priority: SealedPriority | 'all' = 'all'): Promise<SealedScanResult> {
  const { data, error } = await invokeFunction<{
    checked?: number
    updated?: number
    alerted?: number
    queries?: number
    upserted?: number
    skipped?: number
    errors?: string[]
    error?: string
  }>('check-sealed-deals', { priority }, 60000)
  if (error) throw error
  if (data?.error) throw new Error(data.error)
  return {
    checked: data?.checked ?? 0,
    updated: data?.updated ?? 0,
    alerted: data?.alerted ?? 0,
    queries: data?.queries ?? 0,
    upserted: data?.upserted ?? 0,
    skipped: data?.skipped ?? 0,
    errors: data?.errors ?? [],
  }
}
