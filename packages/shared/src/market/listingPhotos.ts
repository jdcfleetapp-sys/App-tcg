import type { ListingPhotoAsset } from '../types/market.ts'

function safePath(value: unknown): string {
  return typeof value === 'string' && !value.split('/').includes('..') ? value.trim() : ''
}

/** Fotos guardadas en la base. Solo valen las rutas del bucket propio; las URL que traigan se ignoran. */
export function listingPhotosFrom(value: unknown, publicUrl: (path: string) => string): ListingPhotoAsset[] {
  if (!Array.isArray(value)) return []
  const photos: ListingPhotoAsset[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    if (row.provider === 'r2') continue
    const fullPath = safePath(row.fullPath)
    const thumbPath = safePath(row.thumbPath)
    if (fullPath || thumbPath) {
      const full = fullPath || thumbPath
      const thumb = thumbPath || fullPath
      photos.push({ fullPath: full, thumbPath: thumb, fullUrl: publicUrl(full), thumbUrl: publicUrl(thumb), provider: 'supabase' })
    }
  }
  return photos
}
