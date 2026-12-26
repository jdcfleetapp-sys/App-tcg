import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator'
import { sizeProblem } from '@kardexia/shared/scanner/photoGeometry'
import {
  CARD_MAX_CHARS,
  CARD_QUALITY,
  cardPlan,
  DECODE_LONG_SIDE,
  fitLongSide,
  PAGE_ATTEMPTS,
  PAGE_MAX_CHARS,
  pageCardCrop,
  sizeLabel,
} from './imagePlan'

export type CardShot = { cardBase64: string; cornerBase64: string; photoUri: string }
export type PageShot = { pageBase64: string; size: string; photoUri: string; image: ImageRef }

/**
 * Abre la foto ya derecha: al decodificarla se aplica la orientación EXIF y al guardarla de nuevo ya no la
 * lleva. Se lee reducida para no llenar la memoria con una foto de 12 MP.
 */
async function openPhoto(uri: string): Promise<ImageRef> {
  const image = await ImageManipulator.manipulate(uri, { maxWidth: DECODE_LONG_SIDE, maxHeight: DECODE_LONG_SIDE }).renderAsync()
  const problem = sizeProblem(image.width, image.height)
  if (problem) throw new Error(problem)
  return image
}

export async function prepareCard(uri: string): Promise<CardShot> {
  const photo = await openPhoto(uri)
  const plan = cardPlan(photo)
  const card = await ImageManipulator.manipulate(photo).crop(plan.crop).resize(plan.card).renderAsync()
  const corner = await ImageManipulator.manipulate(card).crop(plan.corner.crop).resize(plan.corner.size).renderAsync()
  const [cardFile, cornerFile] = await Promise.all([
    card.saveAsync({ format: SaveFormat.JPEG, compress: CARD_QUALITY, base64: true }),
    corner.saveAsync({ format: SaveFormat.JPEG, compress: CARD_QUALITY, base64: true }),
  ])
  if (!cardFile.base64 || (cardFile.base64.length > CARD_MAX_CHARS)) throw new Error('La foto pesa demasiado. Inténtalo otra vez.')
  return { cardBase64: cardFile.base64, cornerBase64: cornerFile.base64 ?? '', photoUri: cardFile.uri }
}

export async function preparePage(uri: string): Promise<PageShot> {
  const photo = await openPhoto(uri)
  for (const attempt of PAGE_ATTEMPTS) {
    const size = fitLongSide(photo, attempt.longSide)
    const image = await ImageManipulator.manipulate(photo).resize(size).renderAsync()
    const file = await image.saveAsync({ format: SaveFormat.JPEG, compress: attempt.quality, base64: true })
    if (file.base64 && file.base64.length <= PAGE_MAX_CHARS) {
      return { pageBase64: file.base64, size: sizeLabel(image), photoUri: file.uri, image }
    }
  }
  throw new Error('La foto de la página pesa demasiado. Acércate un poco o usa otra foto.')
}

/** La carta dentro de la página según su `box`. Sin `box` útil queda la foto completa. */
export async function cropPageCard(page: PageShot, box: unknown): Promise<string> {
  const plan = pageCardCrop(box, page.image)
  if (!plan) return page.photoUri
  try {
    const card = await ImageManipulator.manipulate(page.image).crop(plan.crop).resize(plan.size).renderAsync()
    return (await card.saveAsync({ format: SaveFormat.JPEG, compress: CARD_QUALITY })).uri
  } catch {
    return page.photoUri
  }
}
