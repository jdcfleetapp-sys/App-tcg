/** Rasgos grandes de la carta, legibles aunque el número salga borroso. Todos son opcionales. */
export type Traits = {
  energyType: string | null
  borderColor: 'silver' | 'yellow' | 'gold' | 'other' | null
  cardMechanic: 'standard' | 'ex' | 'EX' | 'V' | 'VMAX' | 'VSTAR' | 'GX' | 'Mega' | 'Trainer' | 'Energy' | null
  artStyle: 'standard' | 'full_art' | 'illustration' | 'gold' | null
}

const BORDERS = ['silver', 'yellow', 'gold', 'other'] as const
const MECHANICS = ['standard', 'ex', 'EX', 'V', 'VMAX', 'VSTAR', 'GX', 'Mega', 'Trainer', 'Energy'] as const
const ART_STYLES = ['standard', 'full_art', 'illustration', 'gold'] as const

/** Un valor fuera de la lista vale null: es mejor no saber que descartar la carta correcta. */
export function cleanTraits(value: Record<string, unknown>): Traits {
  const text = (item: unknown) => (typeof item === 'string' ? item.trim() : '')
  const lower = (item: unknown) => text(item).toLowerCase().replace(/[\s-]+/g, '_')
  const energy = text(value.energyType)
  const mechanic = text(value.cardMechanic)
  return {
    energyType: /^[\p{L} ]{3,20}$/u.test(energy) && !/^(null|none|unknown)$/i.test(energy) ? energy : null,
    borderColor: BORDERS.find((item) => item === lower(value.borderColor)) ?? null,
    // `ex` y `EX` son mecánicas distintas: primero tal cual.
    cardMechanic:
      MECHANICS.find((item) => item === mechanic) ?? MECHANICS.find((item) => item.toLowerCase() === mechanic.toLowerCase()) ?? null,
    artStyle: ART_STYLES.find((item) => item === lower(value.artStyle)) ?? null,
  }
}
