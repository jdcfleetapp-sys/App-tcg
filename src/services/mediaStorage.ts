import { compressListingImage } from '../lib/imageCompression'
import { supabase } from '../lib/supabase'

export type ListingPhotoAsset = {
  fullPath: string
  thumbPath: string
  fullUrl: string
  thumbUrl: string
  provider: 'supabase' | 'r2'
}

export type ListingPhotoTarget = {
  userId: string
  listingId: string
}

export interface MediaStorageProvider {
  uploadListingPhoto(file: File, target: ListingPhotoTarget): Promise<ListingPhotoAsset>
  deleteListingPhotos(photos: ListingPhotoAsset[]): Promise<void>
}

const BUCKET = 'listing-photos'

function publicUrl(path: string): string {
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return data.publicUrl
}

/** La URL sale siempre de la ruta: así una publicación no puede apuntar a una imagen de otro sitio. */
export function listingPhotoFromPaths(fullPath: string, thumbPath: string): ListingPhotoAsset {
  return { fullPath, thumbPath, fullUrl: publicUrl(fullPath), thumbUrl: publicUrl(thumbPath), provider: 'supabase' }
}

function safePath(value: unknown): string {
  return typeof value === 'string' && !value.split('/').includes('..') ? value.trim() : ''
}

/**
 * Fotos guardadas en la base o en un borrador. Se ignoran las URL que traigan: solo valen las rutas del
 * bucket propio. Las `r2` se descartan mientras ese proveedor no exista, porque su URL sería de quien la escribió.
 */
export function listingPhotosFrom(value: unknown): ListingPhotoAsset[] {
  if (!Array.isArray(value)) return []
  const photos: ListingPhotoAsset[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (row.provider === 'r2') continue
    const fullPath = safePath(row.fullPath)
    const thumbPath = safePath(row.thumbPath)
    if (fullPath || thumbPath) photos.push(listingPhotoFromPaths(fullPath || thumbPath, thumbPath || fullPath))
  }
  return photos
}

export const supabaseStorageProvider: MediaStorageProvider = {
  async uploadListingPhoto(file, target) {
    const compressed = await compressListingImage(file)
    const id = crypto.randomUUID()
    const fullPath = `${target.userId}/${target.listingId}/${id}_full.webp`
    const thumbPath = `${target.userId}/${target.listingId}/${id}_thumb.webp`
    const options = { contentType: 'image/webp', cacheControl: '31536000', upsert: false as const }

    const full = await supabase.storage.from(BUCKET).upload(fullPath, compressed.fullBlob, options)
    if (full.error) throw new Error(full.error.message)

    const thumb = await supabase.storage.from(BUCKET).upload(thumbPath, compressed.thumbBlob, options)
    if (thumb.error) {
      await supabase.storage.from(BUCKET).remove([fullPath])
      throw new Error(thumb.error.message)
    }

    return listingPhotoFromPaths(fullPath, thumbPath)
  },

  async deleteListingPhotos(photos) {
    const paths = photos.flatMap((photo) => [photo.fullPath, photo.thumbPath].filter(Boolean))
    if (paths.length === 0) return
    const { error } = await supabase.storage.from(BUCKET).remove(paths)
    if (error) throw new Error(error.message)
  },
}

/**
 * Proveedor futuro. Cambiar `VITE_MEDIA_PROVIDER=r2` y completar este stub
 * (mismas rutas lógicas y el mismo `ListingPhotoAsset`) sin tocar el mercado.
 */
export const r2StorageProvider: MediaStorageProvider = {
  async uploadListingPhoto(file, target) {
    void file
    void target
    throw new Error('Cloudflare R2 todavía no está conectado. Deja el proveedor en supabase.')
  },
  async deleteListingPhotos(photos) {
    void photos
    throw new Error('Cloudflare R2 todavía no está conectado. Deja el proveedor en supabase.')
  },
}

function providerFor(name: ListingPhotoAsset['provider']): MediaStorageProvider {
  return name === 'r2' ? r2StorageProvider : supabaseStorageProvider
}

function activeProvider(): MediaStorageProvider {
  return import.meta.env.VITE_MEDIA_PROVIDER === 'r2' ? r2StorageProvider : supabaseStorageProvider
}

export function uploadListingPhoto(file: File, target: ListingPhotoTarget): Promise<ListingPhotoAsset> {
  return activeProvider().uploadListingPhoto(file, target)
}

export function deleteListingPhotos(photos: ListingPhotoAsset[]): Promise<void> {
  const groups = new Map<ListingPhotoAsset['provider'], ListingPhotoAsset[]>()
  for (const photo of photos) {
    const list = groups.get(photo.provider) ?? []
    list.push(photo)
    groups.set(photo.provider, list)
  }
  return Promise.all([...groups.entries()].map(([name, group]) => providerFor(name).deleteListingPhotos(group))).then(
    () => undefined,
  )
}
