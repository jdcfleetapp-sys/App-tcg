import type { Region } from './pageBox'

const CARD_RATIO = 2.5 / 3.5
const MAX_FILE_BYTES = 30 * 1024 * 1024
/** Por debajo no se lee ni el nombre de una carta. */
const MIN_SIDE = 200
const UNREADABLE = 'No pude abrir esa foto. Usa una imagen JPG, PNG o WebP.'

/** Por qué no se puede usar el archivo, o null. Android a veces no dice el tipo: entonces decide si abre. */
export function fileProblem(file: Pick<File, 'type' | 'size'>): string | null {
  if (file.type && !file.type.startsWith('image/')) return 'Ese archivo no es una foto. Usa una imagen JPG, PNG o WebP.'
  if (file.type === 'image/svg+xml' || file.size === 0) return UNREADABLE
  if (file.size > MAX_FILE_BYTES) return 'La foto pesa más de 30 MB. Usa una más ligera o una captura de pantalla.'
  return null
}

export function sizeProblem(width: number, height: number): string | null {
  return Math.min(width, height) < MIN_SIDE ? 'La foto es muy pequeña para leer las cartas. Usa la original.' : null
}

/** El rectángulo más grande con forma de carta, al centro de la foto. */
export function centerRegion(width: number, height: number): Region {
  if (width / height > CARD_RATIO) {
    const sw = height * CARD_RATIO
    return { sx: (width - sw) / 2, sy: 0, sw, sh: height }
  }
  const sh = width / CARD_RATIO
  return { sx: 0, sy: (height - sh) / 2, sw: width, sh }
}

/** La primera foto de lo que se pega o se suelta; si no hay ninguna, el primer archivo, para poder decir qué falló. */
export function droppedPhoto(files: ArrayLike<File> | null | undefined): File | null {
  const list = Array.from(files ?? [])
  return list.find((file) => file.type.startsWith('image/')) ?? list[0] ?? null
}

/** Abre la foto ya derecha: `naturalWidth`, `naturalHeight` y el dibujo respetan la orientación EXIF. */
export async function withPhoto<T>(file: File, use: (image: HTMLImageElement, width: number, height: number) => Promise<T>): Promise<T> {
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
