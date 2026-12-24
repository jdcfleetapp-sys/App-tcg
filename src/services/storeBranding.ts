import { compressStoreBanner, compressStoreLogo } from '../lib/imageCompression'
import { supabase } from '../lib/supabase'

const BUCKET = 'store-branding'

export type StoreImageKind = 'logo' | 'banner'

async function saveStoreImage(kind: StoreImageKind, url: string | null): Promise<void> {
  const { error } = await supabase.rpc('set_store_image', { p_kind: kind, p_url: url })
  if (error) throw new Error(error.code === '42501' ? 'Solo las tiendas verificadas pueden cambiar sus imágenes.' : 'No pude guardar la imagen. Intenta otra vez.')
}

/** Limpieza sin avisar: un archivo huérfano no debe interrumpir al vendedor. */
async function removeOthers(userId: string, kind: StoreImageKind, keep: string | null): Promise<void> {
  const { data } = await supabase.storage.from(BUCKET).list(userId, { limit: 20 })
  const old = (data ?? [])
    .filter((item) => item.name.startsWith(`${kind}-`) && item.name !== keep)
    .map((item) => `${userId}/${item.name}`)
  if (old.length > 0) await supabase.storage.from(BUCKET).remove(old)
}

export async function uploadStoreImage(userId: string, kind: StoreImageKind, file: File): Promise<void> {
  const blob = await (kind === 'logo' ? compressStoreLogo(file) : compressStoreBanner(file))
  const name = `${kind}-${crypto.randomUUID()}.webp`
  const path = `${userId}/${name}`
  const bucket = supabase.storage.from(BUCKET)
  const { error } = await bucket.upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false })
  if (error) throw new Error('No pude subir la imagen. Intenta otra vez.')
  try {
    await saveStoreImage(kind, bucket.getPublicUrl(path).data.publicUrl)
  } catch (reason) {
    await bucket.remove([path])
    throw reason
  }
  await removeOthers(userId, kind, name)
}

export async function removeStoreImage(userId: string, kind: StoreImageKind): Promise<void> {
  await saveStoreImage(kind, null)
  await removeOthers(userId, kind, null)
}
