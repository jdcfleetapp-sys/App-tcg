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
