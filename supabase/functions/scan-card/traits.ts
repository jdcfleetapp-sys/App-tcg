/** Rasgos grandes de la carta, legibles aunque el número salga borroso. Todos son opcionales. */
export type Traits = {
  energyType: string | null
  borderColor: 'silver' | 'yellow' | 'gold' | 'other' | null
  cardMechanic: 'standard' | 'ex' | 'EX' | 'V' | 'VMAX' | 'VSTAR' | 'GX' | 'Mega' | 'Trainer' | 'Energy' | null
  /** Estilo general, derivado de `art_style`. Lo leen las versiones de la app que no conocen los campos nuevos. */
  artStyle: 'standard' | 'full_art' | 'illustration' | 'gold' | null
  art_style: ArtClass | null
  dominant_palette: 'dark' | 'light' | 'rainbow' | 'gold' | 'colorful' | null
  has_scene_background: boolean | null
  has_trainer_character: boolean | null
}

type ArtClass = 'regular' | 'full_art_plain_bg' | 'rainbow_rare' | 'gold_secret' | 'alt_art_scene' | 'trainer_gallery' | 'illustration_rare' | 'shiny'

const STYLE_OF: Record<ArtClass, Traits['artStyle']> = {
  regular: 'standard',
  full_art_plain_bg: 'full_art',
  rainbow_rare: 'gold',
  gold_secret: 'gold',
  alt_art_scene: 'illustration',
  trainer_gallery: 'illustration',
  illustration_rare: 'illustration',
  shiny: null,
}
export const ART_CLASSES = Object.keys(STYLE_OF) as ArtClass[]
export const PALETTES = ['dark', 'light', 'rainbow', 'gold', 'colorful'] as const

const BORDERS = ['silver', 'yellow', 'gold', 'other'] as const
const MECHANICS = ['standard', 'ex', 'EX', 'V', 'VMAX', 'VSTAR', 'GX', 'Mega', 'Trainer', 'Energy'] as const
const ART_STYLES = ['standard', 'full_art', 'illustration', 'gold'] as const

/** Un valor fuera de la lista vale null: es mejor no saber que descartar la carta correcta. */
export function cleanTraits(value: Record<string, unknown>): Traits {
  const text = (item: unknown) => (typeof item === 'string' ? item.trim() : '')
  const lower = (item: unknown) => text(item).toLowerCase().replace(/[\s-]+/g, '_')
  const energy = text(value.energyType)
  const mechanic = text(value.cardMechanic)
  const artClass = ART_CLASSES.find((item) => item === lower(value.art_style)) ?? null
  return {
    energyType: /^[\p{L} ]{3,20}$/u.test(energy) && !/^(null|none|unknown)$/i.test(energy) ? energy : null,
    borderColor: BORDERS.find((item) => item === lower(value.borderColor)) ?? null,
    // `ex` y `EX` son mecánicas distintas: primero tal cual.
    cardMechanic:
      MECHANICS.find((item) => item === mechanic) ?? MECHANICS.find((item) => item.toLowerCase() === mechanic.toLowerCase()) ?? null,
    artStyle: ART_STYLES.find((item) => item === lower(value.artStyle)) ?? (artClass && STYLE_OF[artClass]),
    art_style: artClass,
    dominant_palette: PALETTES.find((item) => item === lower(value.dominant_palette)) ?? null,
    has_scene_background: typeof value.has_scene_background === 'boolean' ? value.has_scene_background : null,
    has_trainer_character: typeof value.has_trainer_character === 'boolean' ? value.has_trainer_character : null,
  }
}
