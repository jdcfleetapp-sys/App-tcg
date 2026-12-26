import type { CardLanguage } from '../pricing/priceEngine.ts'

/** Las fuentes mezclan inglés, español y mayúsculas distintas: todas llevan a un solo nombre. */
const RARITY_ES: Record<string, string> = {
  common: 'Común',
  comun: 'Común',
  uncommon: 'Infrecuente',
  infrecuente: 'Infrecuente',
  'poco comun': 'Infrecuente',
  rare: 'Rara',
  rara: 'Rara',
  'rare holo': 'Rara Holo',
  'holo rare': 'Rara Holo',
  'rara holo': 'Rara Holo',
  'holo rara': 'Rara Holo',
  'holo rara v': 'Rara Holo V',
  'holo rare v': 'Rara Holo V',
  'double rare': 'Doble Rara',
  'rara doble': 'Doble Rara',
  'ultra rare': 'Ultra Rara',
  'ultra rara': 'Ultra Rara',
  'secret rare': 'Rara Secreta',
  'illustration rare': 'Ilustración Rara',
  'rara ilustracion': 'Ilustración Rara',
  'special illustration rare': 'Ilustración Rara Especial',
  'rara ilustracion especial': 'Ilustración Rara Especial',
  'hyper rare': 'Hiper Rara',
  'mega hyper rare': 'Mega Hiper Rara',
  'shiny rare': 'Rara Brillante',
  'shiny holo rare': 'Rara Holo Brillante',
  'shiny ultra rare': 'Ultra Rara Brillante',
  'radiant rare': 'Rara Radiante',
  'amazing rare': 'Rara Asombrosa',
  'prism rare': 'Rara Prisma',
  'black white rare': 'Rara Blanca y Negra',
  'rara blanca y negra': 'Rara Blanca y Negra',
  'pikachu rare': 'Rara Pikachu',
  'classic collection': 'Colección Clásica',
  'ace spec rare': 'ACE SPEC',
  promo: 'Promo',
}

const EMPTY = /^(?:none|ninguno|ninguna|null|unknown|unconfirmed|n\/a|-)?$/i

/** Nombre visible de la rareza; vacío si la fuente no la dice. */
export function rarityLabel(rarity: string | null | undefined, language: CardLanguage): string {
  const value = rarity?.replace(/\s+/g, ' ').trim() ?? ''
  if (EMPTY.test(value)) return ''
  if (language !== 'ES-LATAM') return value
  const key = value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return RARITY_ES[key] ?? value
}
