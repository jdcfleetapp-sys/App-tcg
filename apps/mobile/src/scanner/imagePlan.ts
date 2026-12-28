import { boxRegion, type Region } from '../../../../packages/shared/src/scanner/pageBox.ts'
import { CARD_RATIO, centerRegion, cornerRegion } from '../../../../packages/shared/src/scanner/photoGeometry.ts'

/** Lado largo de la foto en `1 carta`, como en la web. */
export const CARD_LONG_SIDE = 1280
export const CARD_QUALITY = 0.85
/** Una foto horizontal va entera: con este lado, una carta derecha al centro conserva casi el mismo tamaño. */
export const WIDE_LONG_SIDE = 1600
/** Una carta de la página, solo para verla en pantalla. */
export const CROP_LONG_SIDE = 960
/**
 * En una página cada número mide pocos píxeles: se manda grande y, si pesa demasiado, solo se reduce el
 * tamaño. Nunca baja de 1600 px ni de 0.85, porque el JPEG muy comprimido borra los números.
 */
export const PAGE_ATTEMPTS: readonly { longSide: number; quality: number }[] = [
  { longSide: 2048, quality: 0.88 },
  { longSide: 1800, quality: 0.85 },
  { longSide: 1600, quality: 0.85 },
]
/** Lo que acepta `scan-card` en base64: 1,500,000 caracteres por carta y el doble por página. */
export const CARD_MAX_CHARS = 1_500_000
export const PAGE_MAX_CHARS = 3_000_000
/** Al abrir la foto no hace falta más que esto: se decodifica reducida y no se llena la memoria. */
export const DECODE_LONG_SIDE = 2560

export type Size = { width: number; height: number }
/** Lo que pide `crop()` de expo-image-manipulator. */
export type CropRect = { originX: number; originY: number; width: number; height: number }

/** Tamaño con el lado largo en `longSide` como mucho. Nunca agranda. */
export function fitLongSide(size: Size, longSide: number): Size {
  const scale = Math.min(1, longSide / Math.max(size.width, size.height))
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) }
}

/** Pasa una región a píxeles enteros dentro de la imagen. */
export function toCrop(region: Region, image: Size): CropRect {
  const originX = Math.min(image.width - 1, Math.max(0, Math.round(region.sx)))
  const originY = Math.min(image.height - 1, Math.max(0, Math.round(region.sy)))
  return {
    originX,
    originY,
    width: Math.max(1, Math.min(image.width - originX, Math.round(region.sw))),
    height: Math.max(1, Math.min(image.height - originY, Math.round(region.sh))),
  }
}

/**
 * `1 carta`: el rectángulo con forma de carta al centro de la foto, con el alto de la web (1280 como mucho),
 * y la esquina del número sobre esa carta ya reducida. En una foto horizontal la carta puede estar girada 90°: el
 * recorte vertical la partiría, así que va la foto entera y sin esquina, porque no se sabe dónde está el número.
 */
export function cardPlan(photo: Size): { crop: CropRect; card: Size; corner: { crop: CropRect; size: Size } | null } {
  if (photo.width > photo.height) {
    return { crop: { originX: 0, originY: 0, width: photo.width, height: photo.height }, card: fitLongSide(photo, WIDE_LONG_SIDE), corner: null }
  }
  const crop = toCrop(centerRegion(photo.width, photo.height), photo)
  const height = Math.max(1, Math.min(CARD_LONG_SIDE, crop.height))
  const card = { width: Math.max(1, Math.round(height * CARD_RATIO)), height }
  const corner = cornerRegion(card.width, card.height)
  return { crop, card, corner: { crop: toCrop(corner, card), size: { width: corner.width, height: corner.height } } }
}

/** Recorte de una carta de la página según el `box` de `scan-card`; null si no vino o no sirve. */
export function pageCardCrop(box: unknown, page: Size): { crop: CropRect; size: Size } | null {
  const region = boxRegion(box, page.width, page.height)
  if (!region) return null
  const crop = toCrop(region, page)
  return { crop, size: fitLongSide(crop, CROP_LONG_SIDE) }
}

/** `ancho x alto`, como lo registra `scan-card`. */
export function sizeLabel(size: Size): string {
  return `${size.width}x${size.height}`
}
