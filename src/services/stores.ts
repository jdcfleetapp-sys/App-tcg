import { readAllRows } from '../lib/readAllRows'
import { supabase } from '../lib/supabase'
import { storeImageUrl, trustedAvatarUrl } from '../lib/trustedAvatar'
import type { SellerType } from './profile'

export type PublicStore = {
  sellerId: string
  slug: string
  name: string
  type: SellerType
  /** Logo de la tienda o, si no tiene, la foto de perfil del vendedor. */
  photoUrl: string | null
  bannerUrl: string | null
  about: string
  city: string
  state: string
  ships: boolean
  meetsInPerson: boolean
  whatsapp: string
  facebookUrl: string
  instagramUrl: string
  websiteUrl: string
}

/** Lo que muestra Mercado de cada tienda. Sin WhatsApp ni redes: eso queda en su página. */
export type StoreSummary = Pick<PublicStore, 'sellerId' | 'slug' | 'name' | 'photoUrl' | 'city' | 'state' | 'ships' | 'meetsInPerson'> & {
  /** Publicaciones activas y vigentes. */
  listings: number
  /** Fecha de la más reciente de esas publicaciones. */
  lastListingAt: string | null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** null si la tienda no existe o ya no está verificada. */
export async function getStore(slug: string): Promise<PublicStore | null> {
  const { data, error } = await supabase.rpc('get_store', { p_slug: slug })
  if (error) throw new Error('No pude abrir la tienda. Revisa tu conexión e intenta otra vez.')
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined
  if (!row?.seller_id) return null
  const type = row.store_type
  return {
    sellerId: String(row.seller_id),
    slug: text(row.store_slug),
    name: text(row.store_name),
    type: type === 'physical' || type === 'online' || type === 'both' ? type : 'individual',
    photoUrl: storeImageUrl(row.store_logo_url) ?? trustedAvatarUrl(row.avatar_url),
    bannerUrl: storeImageUrl(row.store_banner_url),
    about: text(row.about),
    city: text(row.city),
    state: text(row.state),
    ships: row.ships === true,
    meetsInPerson: row.meets_in_person === true,
    whatsapp: text(row.whatsapp),
    facebookUrl: text(row.facebook_url),
    instagramUrl: text(row.instagram_url),
    websiteUrl: text(row.website_url),
  }
}

/** Tiendas con página pública, las mismas que abre `get_store`. La base las devuelve juntas y con sus publicaciones contadas. */
export async function listStores(): Promise<StoreSummary[]> {
  try {
    const rows = await readAllRows((from, to) => supabase.rpc('list_stores').order('seller_id', { ascending: true }).range(from, to))
    return rows.map((row) => ({
      sellerId: String(row.seller_id),
      slug: text(row.store_slug),
      name: text(row.store_name),
      photoUrl: storeImageUrl(row.store_logo_url) ?? trustedAvatarUrl(row.avatar_url),
      city: text(row.city),
      state: text(row.state),
      ships: row.ships === true,
      meetsInPerson: row.meets_in_person === true,
      listings: Number(row.active_listings) || 0,
      lastListingAt: text(row.last_listing_at) || null,
    }))
  } catch {
    throw new Error('No pude cargar las tiendas. Revisa tu conexión e intenta otra vez.')
  }
}
