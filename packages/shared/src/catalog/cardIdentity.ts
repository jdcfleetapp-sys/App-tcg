/** Identidad de una carta de TCGdex. Sin red: también lo usan las Edge Functions. */
import { catalogCardId } from './cardLanguage.ts'

export function foldText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function isPocketRarity(rarity: string | null | undefined): boolean {
  if (!rarity) return false
  const text = foldText(rarity)
  if (!text) return false
  if (/\b(?:one|two|three|four|un|uno|dos|tres|cuatro|1|2|3|4)\s+diamonds?\b/.test(text)) return true
  if (/\b(?:un|uno|dos|tres|cuatro)\s+diamantes?\b/.test(text)) return true
  if (/\bcrown\b/.test(text) || /\bcorona\b/.test(text)) return true
  return false
}

export function isPocketCard(card: {
  id: string
  localId?: string | null
  image?: string | null
  rarity?: string | null
}): boolean {
  if (card.image && /\/tcgp\//i.test(card.image)) return true
  const setId = setIdOf(card.id, card.localId ?? '')
  // Series A1, A1a, B2a y promos P-A de TCG Pocket: son digitales, nadie las tiene en una carpeta.
  if (/^(?:tcgp|[ab]\d[a-z]?|p-[ab])$/i.test(setId) || /^(?:[ab]\d[a-z]?|p-[ab])$/i.test(card.id)) return true
  return isPocketRarity(card.rarity)
}

export function setIdOf(cardId: string, localId: string): string {
  const raw = catalogCardId(cardId)
  const suffix = `-${localId}`
  if (localId && raw.endsWith(suffix)) return raw.slice(0, -suffix.length)
  const dash = raw.lastIndexOf('-')
  return dash > 0 ? raw.slice(0, dash) : raw
}

export function needsMarketArt(setId: string, localId: string, imageUrl: string | null): boolean {
  if (!imageUrl || setId === '30th-c') return true
  if (setId !== '30th') return false
  if (!/^\d+$/.test(localId.trim())) return true
  const numeric = Number(localId)
  return Number.isFinite(numeric) && numeric > 161
}
