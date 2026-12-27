import type { ListingPhotoAsset } from '@kardexia/shared'
import * as Crypto from 'expo-crypto'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { supabase } from '../lib/supabase'

const BUCKET = 'listing-photos'

async function bytes(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri)
  return await response.arrayBuffer()
}

async function saveWebp(uri: string, maxSide: number, compress: number): Promise<{ uri: string; size: number }> {
  const image = await ImageManipulator.manipulate(uri, { maxWidth: maxSide, maxHeight: maxSide }).renderAsync()
  const file = await image.saveAsync({ format: SaveFormat.WEBP, compress })
  const data = await bytes(file.uri)
  return { uri: file.uri, size: data.byteLength }
}

async function compressUntil(uri: string, maxSide: number, limit: number): Promise<string> {
  for (const quality of [0.78, 0.65, 0.5, 0.4, 0.3]) {
    const saved = await saveWebp(uri, maxSide, quality)
    if (saved.size <= limit) return saved.uri
  }
  throw new Error('No pude reducir esa foto lo suficiente. Prueba con otra imagen.')
}

/** Sube la foto al mismo bucket `listing-photos` que usa la web. */
export async function uploadListingPhoto(uri: string, userId: string, listingId: string): Promise<ListingPhotoAsset> {
  const fullUri = await compressUntil(uri, 1200, 204800)
  const thumbUri = await compressUntil(uri, 400, 61440)
  const id = Crypto.randomUUID()
  const fullPath = `${userId}/${listingId}/${id}_full.webp`
  const thumbPath = `${userId}/${listingId}/${id}_thumb.webp`
  const bucket = supabase.storage.from(BUCKET)
  const options = { contentType: 'image/webp', cacheControl: '31536000', upsert: false as const }

  const full = await bucket.upload(fullPath, await bytes(fullUri), options)
  if (full.error) throw new Error('No pude subir la foto. Intenta otra vez.')

  const thumb = await bucket.upload(thumbPath, await bytes(thumbUri), options)
  if (thumb.error) {
    await bucket.remove([fullPath])
    throw new Error('No pude subir la foto. Intenta otra vez.')
  }

  return {
    fullPath,
    thumbPath,
    fullUrl: bucket.getPublicUrl(fullPath).data.publicUrl,
    thumbUrl: bucket.getPublicUrl(thumbPath).data.publicUrl,
    provider: 'supabase',
  }
}

export async function compressAvatar(uri: string): Promise<string> {
  return compressUntil(uri, 320, 102400)
}
