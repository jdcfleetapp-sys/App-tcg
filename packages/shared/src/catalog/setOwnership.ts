import type { CardLanguage } from '../pricing/priceEngine.ts'
import { isJapaneseCardId } from './cardLanguage.ts'
import { setIdFromCard, type SetCard } from './sets.ts'

/** Catálogo de expansiones: el occidental (EN y ES-LATAM) o el japonés. */
export type SetCatalog = 'western' | 'jp'

type OwnedRow = { card_id: string; language: CardLanguage | null }
type ValuedLine = { cardId: string; language: CardLanguage; intercambio: number | null; quantity: number }

function inSet(cardId: string, setId: string, catalog: SetCatalog): boolean {
  if (setIdFromCard(cardId) !== setId) return false
  return catalog === 'jp' ? isJapaneseCardId(cardId) : !isJapaneseCardId(cardId)
}

/** Cartas distintas de la expansión que hay en la carpeta, en ese idioma, y lo que valen a Mercado. */
export function setOwnership(
  cards: OwnedRow[],
  lines: ValuedLine[],
  setId: string,
  language: CardLanguage,
  catalog: SetCatalog,
): { unique: number; valueMxn: number } {
  const ids = new Set<string>()
  for (const card of cards) {
    if (!inSet(card.card_id, setId, catalog) || card.language !== language) continue
    ids.add(card.card_id)
  }
  let valueMxn = 0
  for (const line of lines) {
    if (!inSet(line.cardId, setId, catalog) || line.language !== language) continue
    valueMxn += (line.intercambio ?? 0) * line.quantity
  }
  return { unique: ids.size, valueMxn }
}

/** Barra de avance de la colección: 0–100, nunca pasa del total. */
export function setProgress(unique: number, target: number | null): number {
  return target ? Math.min(100, Math.round((unique / target) * 100)) : 0
}

/** `006/165`: el número como viene impreso en la carta. */
export function setNumberLine(card: Pick<SetCard, 'localId'>, total: number | null): string {
  const number = /^\d+$/.test(card.localId) ? card.localId.padStart(3, '0') : card.localId
  return total ? `${number}/${total}` : number
}
