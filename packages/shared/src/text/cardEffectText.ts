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

const ENERGY_LABEL_EN: Record<string, string> = {
  fire: 'Fire',
  r: 'Fire',
  water: 'Water',
  w: 'Water',
  grass: 'Grass',
  g: 'Grass',
  lightning: 'Lightning',
  electric: 'Lightning',
  l: 'Lightning',
  psychic: 'Psychic',
  p: 'Psychic',
  fighting: 'Fighting',
  f: 'Fighting',
  darkness: 'Darkness',
  dark: 'Darkness',
  d: 'Darkness',
  metal: 'Metal',
  steel: 'Metal',
  m: 'Metal',
  dragon: 'Dragon',
  n: 'Dragon',
  fairy: 'Fairy',
  y: 'Fairy',
  colorless: 'Colorless',
  c: 'Colorless',
}

function energyLabel(raw: string | undefined, language: CardLanguage = 'ES-LATAM'): string {
  const key = (raw ?? '').trim().toLowerCase()
  if (language === 'EN') return ENERGY_LABEL_EN[key] ?? (key ? key[0]!.toUpperCase() + key.slice(1) : 'Energy')
  return ENERGY_LABEL[key] ?? (key ? key[0]!.toUpperCase() + key.slice(1) : 'Energía')
}

/** Categoría de `DATOS DE JUEGO`. En la ficha en español `Pokemon` sale `Pokémon`. */
export function categoryLabel(category: string | null | undefined, language: CardLanguage = 'ES-LATAM'): string {
  const text = category?.trim() ?? ''
  if (!text) return ''
  if (language !== 'EN' && /^pokemon$/i.test(text)) return 'Pokémon'
  return text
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
const STAGE_LABEL: Record<string, string> = {
  basic: 'Básico',
  'stage 1': 'Fase 1',
  stage1: 'Fase 1',
  'stage 2': 'Fase 2',
  stage2: 'Fase 2',
  vmax: 'VMAX',
  vstar: 'VSTAR',
  v: 'V',
  ex: 'EX',
  gx: 'GX',
  mega: 'MEGA',
  break: 'BREAK',
  'level-up': 'Nivel+',
  restored: 'Restaurado',
  baby: 'Bebé',
  legend: 'LEYENDA',
}

/** Etapa de `DATOS DE JUEGO`. En ES-LATAM traduce `Basic`, `Stage 1`, `Stage 2`; VMAX, EX y similares se quedan. */
export function stageLabel(stage: string | null | undefined, language: CardLanguage = 'ES-LATAM'): string {
  const text = stage?.trim() ?? ''
  if (!text || language !== 'ES-LATAM') return text
  return STAGE_LABEL[text.toLowerCase()] ?? text
}

export function energyTypes(types: string[], language: CardLanguage = 'ES-LATAM'): string[] {
  if (language !== 'ES-LATAM') return types
  return types.map((type) => {
    const key = type.trim().toLowerCase()
    return key.length > 1 && ENERGY_LABEL[key] ? ENERGY_LABEL[key] : type
  })
}

/**
 * Nombre visible de la carta. En ES-LATAM traduce el tipo si TCGdex lo dejó en inglés dentro del nombre:
 * `Energía Grass Creciente` → `Energía Planta Creciente`.
 */
export function translateCardName(name: string, language: CardLanguage = 'ES-LATAM'): string {
  const text = name.trim()
  if (!text || language !== 'ES-LATAM') return name
  return text.replace(ENGLISH_ENERGY, (type) => energyLabel(type, language))
}

export function formatCardEffectText(text: string, language: CardLanguage = 'ES-LATAM'): string {
  let next = text.replace(ENERGY_SPAN, (tag) => {
    const type = /energy-symbol\s+([a-z]+)/i.exec(tag)?.[1]
    return `[${energyLabel(type, language)}]`
  })
  next = next.replace(/\{([A-Za-z])\}/g, (_match, token: string) => `[${energyLabel(token, language)}]`)
  next = next.replace(/<[^>]+>/g, ' ')
  next = decodeEntities(next)
  if (language === 'ES-LATAM') next = next.replace(ENGLISH_ENERGY, (type) => energyLabel(type))
  return next.replace(/\s+/g, ' ').trim()
}
