import type { CardLanguage } from '../pricing/priceEngine.ts'

const ENERGY_LABEL: Record<string, string> = {
  fire: 'Fuego',
  r: 'Fuego',
  water: 'Agua',
  w: 'Agua',
  grass: 'Planta',
  g: 'Planta',
  lightning: 'Rayo',
  electric: 'Rayo',
  l: 'Rayo',
  psychic: 'Psíquico',
  p: 'Psíquico',
  fighting: 'Lucha',
  f: 'Lucha',
  darkness: 'Oscuridad',
  dark: 'Oscuridad',
  d: 'Oscuridad',
  metal: 'Metal',
  steel: 'Metal',
  m: 'Metal',
  dragon: 'Dragón',
  n: 'Dragón',
  fairy: 'Hada',
  y: 'Hada',
  colorless: 'Incolora',
  c: 'Incolora',
}

const ENERGY_SPAN =
  /<span\b[^>]*class\s*=\s*["'][^"']*energy-symbol[^"']*["'][^>]*>[\s\S]*?<\/span>/gi

function energyLabel(raw: string | undefined): string {
  const key = (raw ?? '').trim().toLowerCase()
  return ENERGY_LABEL[key] ?? (key ? key[0]!.toUpperCase() + key.slice(1) : 'Energía')
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

/** TCGdex deja el tipo en inglés dentro del texto en español: `Descarta 3 Energías Fire`, `Pokémon Water`. */
const ENGLISH_ENERGY = /\b(?:Fire|Water|Grass|Lightning|Psychic|Fighting|Darkness|Metal|Dragon|Fairy|Colorless)\b/g

/**
 * Tipos de la carta para mostrar. Si TCGdex en español no los trae, salen del inglés (`Fire`): en ES-LATAM se
 * traducen. Lo que ya viene en español se queda igual.
 */
export function energyTypes(types: string[], language: CardLanguage = 'ES-LATAM'): string[] {
  if (language !== 'ES-LATAM') return types
  return types.map((type) => {
    const key = type.trim().toLowerCase()
    return key.length > 1 && ENERGY_LABEL[key] ? ENERGY_LABEL[key] : type
  })
}

export function formatCardEffectText(text: string, language: CardLanguage = 'ES-LATAM'): string {
  let next = text.replace(ENERGY_SPAN, (tag) => {
    const type = /energy-symbol\s+([a-z]+)/i.exec(tag)?.[1]
    return `[${energyLabel(type)}]`
  })
  next = next.replace(/\{([A-Za-z])\}/g, (_match, token: string) => `[${energyLabel(token)}]`)
  next = next.replace(/<[^>]+>/g, ' ')
  next = decodeEntities(next)
  if (language === 'ES-LATAM') next = next.replace(ENGLISH_ENERGY, (type) => energyLabel(type))
  return next.replace(/\s+/g, ' ').trim()
}
