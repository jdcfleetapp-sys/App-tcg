export type Region = { sx: number; sy: number; sw: number; sh: number }

/** Margen alrededor de cada carta: la posición que da el lector es aproximada. */
const BOX_PAD = 0.03
/** Más chico que esto no es una carta, es una posición mal leída. */
const MIN_BOX = 40

/** Pasa `[ymin, xmin, ymax, xmax]` (0 a 1000) a píxeles de la foto. `null` si no sirve para recortar. */
export function boxRegion(box: unknown, width: number, height: number): Region | null {
  if (!Array.isArray(box) || box.length !== 4 || !box.every((item) => typeof item === 'number' && Number.isFinite(item))) return null
  const [top, left, bottom, right] = box as number[]
  const w = right - left
  const h = bottom - top
  if (w < MIN_BOX || h < MIN_BOX) return null
  const x0 = Math.max(0, left - w * BOX_PAD)
  const y0 = Math.max(0, top - h * BOX_PAD)
  const x1 = Math.min(1000, right + w * BOX_PAD)
  const y1 = Math.min(1000, bottom + h * BOX_PAD)
  if (x1 <= x0 || y1 <= y0) return null
  return { sx: (x0 / 1000) * width, sy: (y0 / 1000) * height, sw: ((x1 - x0) / 1000) * width, sh: ((y1 - y0) / 1000) * height }
}

/** Corre `work` sobre todos, de `size` en `size`, para no pedir al catálogo toda la página de golpe. */
export async function eachLimited<T>(list: readonly T[], size: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  const run = async () => {
    while (next < list.length) {
      const item = list[next]
      next += 1
      await work(item)
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, run))
}
