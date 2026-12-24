const INPUT_LIMIT = 15 * 1024 * 1024

export type CompressedListingImage = {
  fullBlob: Blob
  thumbBlob: Blob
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

/** Recorte centrado con la proporción `width / height` más grande que quepa en la foto. */
export function centerCrop(width: number, height: number, ratio: number): { left: number; top: number; width: number; height: number } {
  const cropWidth = Math.min(width, height * ratio)
  const cropHeight = Math.min(height, width / ratio)
  return { left: (width - cropWidth) / 2, top: (height - cropHeight) / 2, width: cropWidth, height: cropHeight }
}

/** Con `ratio` recorta al centro; `maxSide` es el ancho si además `exact`, que también agranda fotos chicas. */
type Frame = { ratio: number; exact?: boolean }

function renderBlob(bitmap: ImageBitmap, maxSide: number, quality: number, frame?: Frame): Promise<Blob> {
  const crop = centerCrop(bitmap.width, bitmap.height, frame?.ratio ?? bitmap.width / bitmap.height)
  const size = frame?.exact
    ? { width: maxSide, height: Math.round(maxSide / frame.ratio) }
    : scaledSize(crop.width, crop.height, maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('No pude preparar la imagen.'))
  context.drawImage(bitmap, crop.left, crop.top, crop.width, crop.height, 0, 0, size.width, size.height)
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
async function compressWithin(file: File, steps: [number, number][], limit: number, frame?: Frame): Promise<Blob> {
  const bitmap = await openImage(file)
  try {
    for (const [maxSide, quality] of steps) {
      const blob = await renderBlob(bitmap, maxSide, quality, frame)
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
  return compressWithin(file, [[320, 0.8], [320, 0.6], [256, 0.5]], 102400, { ratio: 1 })
}

/** Logo de tienda: 400×400 recortado al centro, hasta 150 KB. */
export function compressStoreLogo(file: File): Promise<Blob> {
  return compressWithin(file, [[400, 0.85], [400, 0.7], [400, 0.5]], 153600, { ratio: 1, exact: true })
}

/** Banner de tienda: 1200×400 recortada al centro, hasta 300 KB. */
export function compressStoreBanner(file: File): Promise<Blob> {
  return compressWithin(file, [[1200, 0.82], [1200, 0.65], [1200, 0.45], [1200, 0.3]], 307200, { ratio: 3, exact: true })
}

/** Portada de un aviso: 1200×630 recortada al centro, hasta 400 KB. */
export function compressPostCover(file: File): Promise<Blob> {
  return compressWithin(file, [[1200, 0.82], [1200, 0.65], [1200, 0.45], [1200, 0.3]], 409600, { ratio: 1200 / 630, exact: true })
}

/** Foto de una publicación: hasta 200 KB con lado largo de 1200, y miniatura de 400. */
export async function compressListingImage(file: File): Promise<CompressedListingImage> {
  const fullBlob = await compressWithin(
    file,
    [[1200, 0.78], [1200, 0.65], [1100, 0.55], [1000, 0.45], [800, 0.4], [700, 0.3]],
    204800,
  )
  const thumbBlob = await compressWithin(file, [[400, 0.72], [360, 0.5]], 61440)
  return { fullBlob, thumbBlob }
}
