import type { CardLanguage } from '../pricing/priceEngine.ts'

export const JP_CARD_PREFIX = 'ja:'

export function isJapaneseCardId(cardId: string): boolean {
  return cardId.startsWith(JP_CARD_PREFIX)
}

export function toJapaneseCardId(cardId: string): string {
  const trimmed = cardId.trim()
  return isJapaneseCardId(trimmed) ? trimmed : `${JP_CARD_PREFIX}${trimmed}`
}

export function catalogCardId(cardId: string): string {
  return isJapaneseCardId(cardId) ? cardId.slice(JP_CARD_PREFIX.length) : cardId
}

export function asCardLanguage(value: unknown): CardLanguage {
  if (value === 'EN' || value === 'JP') return value
  return 'ES-LATAM'
}

export function languageBadge(language: CardLanguage): string {
  if (language === 'EN') return 'EN'
  if (language === 'JP') return 'JP'
  return 'ES'
}

export function usesUsdMarket(language: CardLanguage): boolean {
  return language !== 'ES-LATAM'
}
