import { isJapaneseCardId, languageBadge } from './cardLanguage.ts'
import type { CardLanguage } from '../pricing/priceEngine.ts'

/** Micro-badge de Explorar / Destacadas. `Solo EN` si el usuario pidió ES-LATAM y la carta no tiene edición en español. */
export function exploreLanguageBadge(input: {
  cardId: string
  userLang: CardLanguage
  cardLang?: CardLanguage | null
  imageEs?: string | null
  imageEn?: string | null
  spanishAvailable?: boolean | null
}): string {
  if (input.cardLang === 'JP' || isJapaneseCardId(input.cardId)) return 'JP'
  if (input.userLang === 'EN') return 'EN'
  if (input.spanishAvailable === false) return 'Solo EN'
  if (input.spanishAvailable !== true && !input.imageEs && input.imageEn) return 'Solo EN'
  return languageBadge(input.cardLang === 'EN' ? 'EN' : 'ES-LATAM')
}

export function sheetLanguageNotice(input: {
  userLang: CardLanguage
  sheetLang: CardLanguage
  spanishAvailable: boolean
}): string | null {
  if (input.userLang !== 'ES-LATAM' || input.sheetLang === 'JP') return null
  if (!input.spanishAvailable) return 'Sin precio ES-LATAM todavía · Cotizada en EN'
  if (input.sheetLang === 'EN') return 'Viendo precio EN'
  return null
}

export function sheetPriceSourceNote(sheetLang: CardLanguage, source: string): string {
  if (sheetLang === 'EN') return `Viendo precio EN · ${source}`
  if (sheetLang === 'ES-LATAM') return source
  return source
}
