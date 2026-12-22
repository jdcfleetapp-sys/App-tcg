import { invokeFunction } from '../lib/fetchWithTimeout'
import { supabase } from '../lib/supabase'

export type SealedPriority = 'hot' | 'normal'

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
}

function asMoney(value: number | string | null): number | null {
  if (value == null || value === '') return null
  const amount = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(amount) ? amount : null
}

function mapRow(row: SealedRow): SealedProduct {
  return {
    id: row.id,
    setName: row.set_name,
    productName: row.product_name,
    productType: row.product_type,
    language: row.language,
    packsCount: row.packs_count,
    msrpMxn: asMoney(row.msrp_mxn),
    bestPriceMxn: asMoney(row.best_price_mxn),
    storeName: row.store_name,
    affiliateUrl: row.affiliate_url,
    imageUrl: row.image_url,
    countryCode: row.country_code,
    priority: row.priority === 'hot' ? 'hot' : 'normal',
    inStock: row.in_stock,
    updatedAt: row.updated_at,
  }
}

export async function listSealedProducts(countryCode: string): Promise<SealedProduct[]> {
  const { data, error } = await supabase
    .from('sealed_products')
    .select(
      'id, set_name, product_name, product_type, language, packs_count, msrp_mxn, best_price_mxn, store_name, affiliate_url, image_url, country_code, priority, in_stock, updated_at',
    )
    .eq('country_code', countryCode)
    .order('priority', { ascending: true })
    .order('updated_at', { ascending: false })

  if (error) throw new Error(error.message)
  return ((data ?? []) as SealedRow[]).map(mapRow)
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
