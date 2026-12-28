/** Posición de una carta en la foto, `[ymin, xmin, ymax, xmax]` de 0 a 1000. */
export type Box = number[]

type Placed = { box: Box | null; name: string; number: string | null; confidence: 'high' | 'low' | null; numberConfidence: 'high' | 'low' | null }

const SAME_PLACE = 0.55
/** Un recorte casi dentro de otro con la misma carta leída también es repetido, aunque sus tamaños difieran. */
const INSIDE = 0.85

const area = ([top, left, bottom, right]: Box) => Math.max(0, bottom - top) * Math.max(0, right - left)

function shared(a: Box, b: Box): number {
  return area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])])
}

/** Intersección entre unión: 1 es el mismo recorte, 0 no se tocan. */
export function overlap(a: Box, b: Box): number {
  const common = shared(a, b)
  const union = area(a) + area(b) - common
  return union > 0 ? common / union : 0
}

function samePlace(a: Placed, b: Placed): boolean {
  if (!a.box || !b.box) return false
  if (overlap(a.box, b.box) >= SAME_PLACE) return true
  const smaller = Math.min(area(a.box), area(b.box))
  const sameCard = a.name !== '' && a.name.toLowerCase() === b.name.toLowerCase() && a.number === b.number
  return sameCard && smaller > 0 && shared(a.box, b.box) / smaller >= INSIDE
}

const trust = (card: Placed) => (card.confidence === 'high' ? 4 : 0) + (card.number ? 2 : 0) + (card.numberConfidence === 'high' ? 1 : 0)

/**
 * Quita las lecturas repetidas del mismo lugar de la foto y conserva la más confiable, en el orden original. Dos
 * copias de una carta en bolsillos distintos no se tocan, así que se quedan las dos.
 */
export function dropRepeatedBoxes<T extends Placed>(cards: T[]): T[] {
  const kept: T[] = []
  for (const card of [...cards].sort((left, right) => trust(right) - trust(left))) {
    if (!kept.some((other) => samePlace(card, other))) kept.push(card)
  }
  return cards.filter((card) => kept.includes(card))
}
