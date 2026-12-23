const FULL_MAX = 1200
const THUMB_MAX = 400
const FULL_QUALITY = 0.78
const THUMB_QUALITY = 0.75
const BUCKET_LIMIT = 524288
const INPUT_LIMIT = 15 * 1024 * 1024

export type CompressedListingImage = {
  fullBlob: Blob
  thumbBlob: Blob
  width: number
  height: number
}

function supportsWebp(): boolean {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  return canvas.toDataURL('image/webp').startsWith('data:image/webp')
}

function looksLikeImage(file: File): boolean {
  if (file.type.startsWith('image/')) return true
  return /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name)
}

function scaledSize(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longSide = Math.max(width, height)
  const ratio = longSide > maxSide ? maxSide / longSide : 1
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

function renderBlob(bitmap: ImageBitmap, maxSide: number, quality: number, square = false): Promise<Blob> {
  const crop = Math.min(bitmap.width, bitmap.height)
  const size = square ? scaledSize(crop, crop, maxSide) : scaledSize(bitmap.width, bitmap.height, maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('No pude preparar la imagen.'))
  if (square) {
    const left = (bitmap.width - crop) / 2
    const top = (bitmap.height - crop) / 2
    context.drawImage(bitmap, left, top, crop, crop, 0, 0, size.width, size.height)
  } else {
    context.drawImage(bitmap, 0, 0, size.width, size.height)
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No pude comprimir la foto.'))
          return
        }
        if (blob.type && blob.type !== 'image/webp') {
          reject(new Error('Este navegador no puede generar WebP. Prueba con Chrome, Edge o Safari reciente.'))
          return
        }
        resolve(blob)
      },
      'image/webp',
      quality,
    )
  })
}

async function openImage(file: File): Promise<ImageBitmap> {
  if (!(file instanceof File) || file.size <= 0) {
    throw new Error('Elige una imagen.')
  }
  if (!looksLikeImage(file)) {
    throw new Error('La foto tiene que ser una imagen (JPG, PNG o WebP).')
  }
  if (file.size > INPUT_LIMIT) {
    throw new Error('Esa foto pesa demasiado. Usa una de menos de 15 MB.')
  }
  if (!supportsWebp()) {
    throw new Error('Este navegador no puede generar WebP. Prueba con Chrome, Edge o Safari reciente.')
  }
  try {
    return await createImageBitmap(file)
  } catch {
    throw new Error('No pude leer esa foto. Prueba con JPG, PNG o WebP.')
  }
}

/** Prueba cada combinación de tamaño y calidad hasta que la foto quepa en `limit` bytes. */
async function compressWithin(file: File, steps: [number, number][], limit: number, square = false): Promise<Blob> {
  const bitmap = await openImage(file)
  try {
    for (const [maxSide, quality] of steps) {
      const blob = await renderBlob(bitmap, maxSide, quality, square)
      if (blob.size <= limit) return blob
    }
    throw new Error('No pude reducir esa foto lo suficiente. Prueba con otra imagen.')
  } finally {
    bitmap.close()
  }
}

/** Foto de la tienda para revisar una solicitud: hasta 400 KB, normalmente cerca de 150. */
export function compressStorePhoto(file: File): Promise<Blob> {
  return compressWithin(file, [[1200, 0.72], [1200, 0.55], [1000, 0.45], [800, 0.4]], 409600)
}

/** Foto de perfil cuadrada, recortada al centro: hasta 100 KB. */
export function compressAvatar(file: File): Promise<Blob> {
  return compressWithin(file, [[320, 0.8], [320, 0.6], [256, 0.5]], 102400, true)
}

/**
 * Genera la foto de ficha (lado largo 1200, calidad 0.78) y la miniatura
 * (lado largo 400, calidad 0.75). Si el archivo grande no cabe en el bucket
 * de 512 KB, baja la calidad solo en ese caso.
 */
export async function compressListingImage(file: File): Promise<CompressedListingImage> {
  const bitmap = await openImage(file)

  try {
    const fullSize = scaledSize(bitmap.width, bitmap.height, FULL_MAX)
    let fullBlob = await renderBlob(bitmap, FULL_MAX, FULL_QUALITY)
    if (fullBlob.size > BUCKET_LIMIT) fullBlob = await renderBlob(bitmap, FULL_MAX, 0.62)
    if (fullBlob.size > BUCKET_LIMIT) fullBlob = await renderBlob(bitmap, 1000, 0.5)
    if (fullBlob.size > BUCKET_LIMIT) {
      throw new Error('La foto sigue pesando más de 512 KB. Prueba con otra imagen.')
    }
    const thumbBlob = await renderBlob(bitmap, THUMB_MAX, THUMB_QUALITY)
    return { fullBlob, thumbBlob, width: fullSize.width, height: fullSize.height }
  } finally {
    bitmap.close()
  }
}
