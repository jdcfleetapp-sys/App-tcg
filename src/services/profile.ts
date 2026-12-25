import type { SellerType } from '@kardexia/shared'
import { compressAvatar, compressStorePhoto } from '../lib/imageCompression'
import { supabase } from '../lib/supabase'
import { storeImageUrl, trustedAvatarUrl } from '../lib/trustedAvatar'

const PHOTO_BUCKET = 'seller-photos'
const AVATAR_BUCKET = 'avatars'
export const MAX_STORE_PHOTOS = 4

export type MyProfile = {
  /** Nombre visible, si guardó uno. */
  displayName: string | null
  avatarUrl: string | null
  createdAt: string
  isVerifiedSeller: boolean
  storeSlug: string | null
  storeLogoUrl: string | null
  storeBannerUrl: string | null
}

export type ApplicationStatus = 'pending' | 'approved' | 'rejected'

export type { SellerType } from '@kardexia/shared'

export type SellerApplicationInput = {
  sellerType: SellerType
  storeName: string
  whatsapp: string
  city: string
  state: string
  address: string
  ships: boolean
  meetsInPerson: boolean
  facebookUrl: string
  instagramUrl: string
  websiteUrl: string
  photoPaths: string[]
  about: string
}

export type SellerApplication = SellerApplicationInput & {
  status: ApplicationStatus
  reviewNote: string | null
  submittedAt: string
}

export type ReviewableApplication = SellerApplication & {
  userId: string
  email: string
  displayName: string | null
  username: string | null
  avatarUrl: string | null
  memberSince: string
  tradeCount: number
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asStatus(value: unknown): ApplicationStatus {
  return value === 'approved' || value === 'rejected' ? value : 'pending'
}

function asSellerType(value: unknown): SellerType {
  return value === 'physical' || value === 'online' || value === 'both' ? value : 'individual'
}

function mapApplication(row: Record<string, unknown>): SellerApplication {
  return {
    status: asStatus(row.status),
    sellerType: asSellerType(row.seller_type),
    storeName: text(row.store_name),
    whatsapp: text(row.contact_whatsapp),
    city: text(row.city),
    state: text(row.state),
    address: text(row.address),
    ships: row.ships === true,
    meetsInPerson: row.meets_in_person === true,
    facebookUrl: text(row.facebook_url),
    instagramUrl: text(row.instagram_url),
    websiteUrl: text(row.website_url),
    photoPaths: Array.isArray(row.photo_paths) ? row.photo_paths.filter((path) => typeof path === 'string') : [],
    about: text(row.about),
    reviewNote: text(row.review_note).trim() || null,
    submittedAt: text(row.submitted_at),
  }
}

function failure(error: { message: string; code?: string }): Error {
  if (error.code === '23514') return new Error('Revisa los datos: alguno no tiene el formato esperado.')
  return new Error(error.message)
}

export async function getMyProfile(userId: string): Promise<MyProfile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, avatar_url, created_at, is_verified_seller, store_slug, store_logo_url, store_banner_url')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw failure(error)
  if (!data) throw new Error('Tu perfil todavía no está listo. Cierra sesión y vuelve a entrar.')
  const row = data as {
    display_name: string | null
    avatar_url: string | null
    created_at: string
    is_verified_seller: boolean
    store_slug: string | null
    store_logo_url: string | null
    store_banner_url: string | null
  }
  return {
    displayName: row.display_name,
    avatarUrl: trustedAvatarUrl(row.avatar_url),
    createdAt: row.created_at,
    isVerifiedSeller: row.is_verified_seller === true,
    storeSlug: row.store_slug,
    storeLogoUrl: storeImageUrl(row.store_logo_url),
    storeBannerUrl: storeImageUrl(row.store_banner_url),
  }
}

/** `null` quita el nombre guardado. */
export async function saveDisplayName(userId: string, name: string | null): Promise<void> {
  const { error } = await supabase.from('profiles').update({ display_name: name }).eq('id', userId)
  if (error) throw failure(error)
}

export async function getMyApplication(userId: string): Promise<SellerApplication | null> {
  const { data, error } = await supabase
    .from('seller_applications')
    .select(
      'status, seller_type, store_name, contact_whatsapp, city, state, address, ships, meets_in_person, facebook_url, instagram_url, website_url, photo_paths, about, review_note, submitted_at',
    )
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw failure(error)
  return data ? mapApplication(data as Record<string, unknown>) : null
}

function sellerPayload(input: SellerApplicationInput) {
  return {
    seller_type: input.sellerType,
    store_name: input.storeName,
    whatsapp: input.whatsapp,
    city: input.city,
    state: input.state,
    address: input.address,
    ships: input.ships,
    meets_in_person: input.meetsInPerson,
    facebook_url: input.facebookUrl,
    instagram_url: input.instagramUrl,
    website_url: input.websiteUrl,
    photo_paths: input.photoPaths,
    about: input.about,
  }
}

export async function submitSellerApplication(input: SellerApplicationInput): Promise<void> {
  const { error } = await supabase.rpc('submit_seller_application', { p_data: sellerPayload(input) })
  if (error) throw failure(error)
}

/** Para quien ya está verificado: no vuelve a revisión y sus publicaciones toman el contacto nuevo. */
export async function updateSellerDetails(input: SellerApplicationInput): Promise<void> {
  const { error } = await supabase.rpc('update_seller_details', { p_data: sellerPayload(input) })
  if (error) throw failure(error)
}

export async function uploadStorePhoto(userId: string, file: File): Promise<string> {
  const blob = await compressStorePhoto(file)
  const path = `${userId}/${crypto.randomUUID()}.webp`
  const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/webp', upsert: false })
  if (error) throw new Error('No pude subir la foto. Intenta otra vez.')
  return path
}

/** Limpieza sin avisar: una foto huérfana no debe interrumpir al usuario. */
export async function deleteStorePhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return
  await supabase.storage.from(PHOTO_BUCKET).remove(paths)
}

/** Borra las fotos propias que no quedaron en la solicitud. */
export async function pruneStorePhotos(userId: string, keep: string[]): Promise<void> {
  const { data } = await supabase.storage.from(PHOTO_BUCKET).list(userId, { limit: 20 })
  const extra = (data ?? []).map((item) => `${userId}/${item.name}`).filter((path) => !keep.includes(path))
  await deleteStorePhotos(extra)
}

/** Enlaces temporales (10 minutos), porque el bucket es privado. */
export async function storePhotoUrls(paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>()
  if (paths.length === 0) return urls
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 600)
  if (error) return urls
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl)
  }
  return urls
}

async function removeOldAvatars(userId: string, keep: string | null): Promise<void> {
  const { data } = await supabase.storage.from(AVATAR_BUCKET).list(userId, { limit: 20 })
  const old = (data ?? []).map((item) => `${userId}/${item.name}`).filter((path) => path !== keep)
  if (old.length > 0) await supabase.storage.from(AVATAR_BUCKET).remove(old)
}

async function saveAvatarUrl(userId: string, url: string | null): Promise<void> {
  const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', userId)
  if (error) throw failure(error)
}

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const blob = await compressAvatar(file)
  const path = `${userId}/${crypto.randomUUID()}.webp`
  const bucket = supabase.storage.from(AVATAR_BUCKET)
  const { error } = await bucket.upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false })
  if (error) throw new Error('No pude subir la foto. Intenta otra vez.')
  const url = bucket.getPublicUrl(path).data.publicUrl
  await saveAvatarUrl(userId, url)
  await removeOldAvatars(userId, path)
  return url
}

/** Vuelve a la foto de la cuenta con la que inició sesión, si tiene. */
export async function resetAvatar(userId: string, original: string | null): Promise<void> {
  await saveAvatarUrl(userId, original)
  await removeOldAvatars(userId, null)
}

/** Solicitudes por revisar, o `null` si la cuenta no es de administrador. */
export async function countPendingApplications(): Promise<number | null> {
  const { data, error } = await supabase.rpc('pending_seller_applications')
  if (error || typeof data !== 'number') return null
  return data
}

export async function listSellerApplications(): Promise<ReviewableApplication[]> {
  const { data, error } = await supabase.rpc('list_seller_applications')
  if (error) throw failure(error)
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    ...mapApplication(row),
    userId: text(row.user_id),
    email: text(row.email),
    displayName: text(row.display_name).trim() || null,
    username: text(row.username).trim() || null,
    avatarUrl: trustedAvatarUrl(row.avatar_url),
    memberSince: text(row.member_since),
    tradeCount: Number(row.trade_count) || 0,
  }))
}

/** `submittedAt` tal como llegó: si la persona reenvió su solicitud mientras se revisaba, la base no la acepta. */
export async function reviewSellerApplication(
  userId: string,
  approve: boolean,
  note: string,
  submittedAt: string,
): Promise<void> {
  const { error } = await supabase.rpc('review_seller_application', {
    p_user_id: userId,
    p_approve: approve,
    p_note: note.trim() || null,
    p_submitted_at: submittedAt,
  })
  if (error) throw failure(error)
}
