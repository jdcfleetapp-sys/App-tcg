import { sizeProblem } from '@kardexia/shared/scanner/photoGeometry'

export { centerRegion, sizeProblem } from '@kardexia/shared/scanner/photoGeometry'

const MAX_FILE_BYTES = 30 * 1024 * 1024
const UNREADABLE = 'No pude abrir esa foto. Usa una imagen JPG, PNG o WebP.'

/** Por qué no se puede usar el archivo, o null. Android a veces no dice el tipo: entonces decide si abre. */
export function fileProblem(file: Pick<File, 'type' | 'size'>): string | null {
  if (file.type && !file.type.startsWith('image/')) return 'Ese archivo no es una foto. Usa una imagen JPG, PNG o WebP.'
  if (file.type === 'image/svg+xml' || file.size === 0) return UNREADABLE
  if (file.size > MAX_FILE_BYTES) return 'La foto pesa más de 30 MB. Usa una más ligera o una captura de pantalla.'
  return null
}

/** La primera foto de lo que se pega o se suelta; si no hay ninguna, el primer archivo, para poder decir qué falló. */
export function droppedPhoto(files: ArrayLike<File> | null | undefined): File | null {
  const list = Array.from(files ?? [])
  return list.find((file) => file.type.startsWith('image/')) ?? list[0] ?? null
}

/** Abre la foto ya derecha: `naturalWidth`, `naturalHeight` y el dibujo respetan la orientación EXIF. */
export async function withPhoto<T>(file: Blob, use: (image: HTMLImageElement, width: number, height: number) => Promise<T>): Promise<T> {
  const problem = fileProblem(file)
  if (problem) throw new Error(problem)
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error(UNREADABLE))
      image.src = url
    })
    const small = sizeProblem(image.naturalWidth, image.naturalHeight)
    if (small) throw new Error(small)
    return await use(image, image.naturalWidth, image.naturalHeight)
  } finally {
    URL.revokeObjectURL(url)
  }
}
