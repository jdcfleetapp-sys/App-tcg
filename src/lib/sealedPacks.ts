import type { CardLanguage } from '../engine/priceEngine'

/** Sobres habituales por tipo, como sugerencia. Vacío donde cambia de un producto a otro. */
export function suggestedPacks(type: string, language: CardLanguage): string {
  if (type === 'ETB') return '9'
  if (type === 'Booster Box') return language === 'JP' ? '30' : '36'
  if (type === 'Booster Bundle') return '6'
  if (type === 'UPC') return '16'
  if (type === 'Blister') return '3'
  return ''
}
