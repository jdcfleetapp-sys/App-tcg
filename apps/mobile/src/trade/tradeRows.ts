import { variantLabel } from '../../../../packages/shared/src/pricing/cardVariants.ts'

/** Cartas de `Mi Carpeta` que se muestran de una vez: cada fila lleva su miniatura. */
export const FOLDER_STEP = 60

type RowParts = {
  numberLabel?: string | null
  setName?: string | null
  condition: string
  language: string
  /** En el buscador todavía no se sabe. */
  variant?: string | null
}

/** `027/128 · 30th Celebration · NM · EN · Holo`: lo que distingue dos cartas con el mismo nombre. */
export function tradeRowDetail({ numberLabel, setName, condition, language, variant }: RowParts): string {
  const special = variant && variant !== 'normal' ? variantLabel(variant) : null
  return [numberLabel, setName, condition, language, special].filter(Boolean).join(' · ')
}
