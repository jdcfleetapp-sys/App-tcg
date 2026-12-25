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

/**
 * Tiendas con página pública. `get_store` decide cuáles lo son, igual que en `/tienda/:slug`, y es la única lectura
 * que da nombre y ubicación: `seller_applications` solo la ve su dueño. Pide una por tienda.
 */
export async function listStores(): Promise<StoreSummary[]> {
  try {
    const [profiles, listings] = await Promise.all([
      readAllRows((from, to) =>
        supabase.from('profiles').select('id,store_slug').not('store_slug', 'is', null).order('id', { ascending: true }).range(from, to),
      ),
      readAllRows((from, to) =>
        supabase
          .from('market_listings')
          .select('id,user_id,created_at')
          .eq('status', 'active')
          .gt('expires_at', new Date().toISOString())
          .order('id', { ascending: true })
          .range(from, to),
      ),
    ])
    const activity = new Map<string, { count: number; last: string }>()
    for (const row of listings) {
      const seller = String(row.user_id)
      const created = text(row.created_at)
      const current = activity.get(seller)
      activity.set(seller, { count: (current?.count ?? 0) + 1, last: current && current.last > created ? current.last : created })
    }
    const stores = await Promise.all(profiles.map((row) => getStore(text(row.store_slug))))
    return stores.flatMap((store) => {
      if (!store) return []
      const { sellerId, slug, name, photoUrl, city, state, ships, meetsInPerson } = store
      const active = activity.get(sellerId)
      return [{ sellerId, slug, name, photoUrl, city, state, ships, meetsInPerson, listings: active?.count ?? 0, lastListingAt: active?.last ?? null }]
    })
  } catch {
    throw new Error('No pude cargar las tiendas. Revisa tu conexión e intenta otra vez.')
  }
}
