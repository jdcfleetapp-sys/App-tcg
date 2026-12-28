import { isAlternateArt } from './alternateArts.ts'
import type { ArtStyle } from './traits.ts'

/** `art_style` de `scan-card`: qué versión de la carta se ve, para separar las que comparten nombre y PS. */
export type ArtClass =
  | 'regular'
  | 'full_art_plain_bg'
  | 'rainbow_rare'
  | 'gold_secret'
  | 'alt_art_scene'
  | 'trainer_gallery'
  | 'illustration_rare'
  | 'shiny'

export type ArtTraits = {
  artClass?: ArtClass | null
  /** `dark`, `light`, `rainbow`, `gold` o `colorful`. */
  dominantPalette?: string | null
  hasSceneBackground?: boolean | null
  hasTrainerCharacter?: boolean | null
}

/** El estilo general de cada clase, el que usa el resto del emparejamiento. */
const STYLE_OF: Record<ArtClass, ArtStyle | null> = {
  regular: 'standard',
  full_art_plain_bg: 'full_art',
  rainbow_rare: 'gold',
  gold_secret: 'gold',
  alt_art_scene: 'illustration',
  trainer_gallery: 'illustration',
  illustration_rare: 'illustration',
  shiny: null,
}

/** Nombres de rareza con los que el lector también describe esas mismas versiones. Igual que en `scan-card/traits.ts`. */
const ALIASES: Record<string, ArtClass> = {
  full_art: 'full_art_plain_bg',
  special_illustration_rare: 'illustration_rare',
  hyper_rare: 'gold_secret',
}

export function cleanArtClass(value: unknown): ArtClass | null {
  const raw = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  const text = Object.prototype.hasOwnProperty.call(ALIASES, raw) ? ALIASES[raw]! : raw
  return Object.prototype.hasOwnProperty.call(STYLE_OF, text) ? (text as ArtClass) : null
}

export function styleOfClass(value: ArtClass | null): ArtStyle | null {
  return value && STYLE_OF[value]
}

/** Clase de una carta del catálogo. `metal` es Rainbow o Gold: TCGdex llama `Secret Rare` a las dos. */
export type CatalogArt = 'plain' | 'metal' | 'alternate' | 'gallery' | 'illustration' | 'shiny'

const GALLERY_NUMBER = /^(?:TG|GG)\d+$/i
/** Antes de Sol y Luna, `Secret Rare` y `Ultra Rare` no dicen cómo es el fondo. */
const MODERN_SETS = /^(?:sm|swsh|sv|me)\d/i

/** Null si el catálogo no permite saberlo, por ejemplo una promo o una carta normal. */
export function catalogArt(setId: string, localId: string, rarity: string): CatalogArt | null {
  const text = rarity.toLowerCase()
  if (GALLERY_NUMBER.test(localId)) return 'gallery'
  if (isAlternateArt(setId, localId)) return 'alternate'
  if (text.includes('illustration')) return 'illustration'
  if (text.includes('shiny') || /^SV\d+$/i.test(localId)) return 'shiny'
  if (!MODERN_SETS.test(setId)) return null
  if (/hyper|secret|gold|rainbow|crown/.test(text)) return 'metal'
  return /ultra|full art/.test(text) ? 'plain' : null
}

/** `clash`: lo que se ve no puede ser esa carta (una escena oscura contra una Rainbow). */
export type ArtFit = 'exact' | 'near' | 'clash'

/** Con `trainer`, la carta es un Entrenador o un Estadio: su Full Art ya es una escena y las clases se confunden. */
export function artFit(read: ArtTraits, card: CatalogArt | null, trainer = false): ArtFit | null {
  const seen = read.artClass
  if (!card) return null
  if (trainer && seen && seen !== 'regular' && (card === 'plain' || card === 'illustration')) return 'near'
  const metal = seen === 'rainbow_rare' || seen === 'gold_secret'
  if (card === 'metal' && !metal && seen !== 'regular' && read.dominantPalette === 'dark') return 'clash'
  if (!seen || seen === 'regular') return null
  if (seen === 'shiny') return card === 'shiny' ? 'exact' : null
  if (card === 'shiny') return null
  const scene = card === 'alternate' || card === 'gallery' || card === 'illustration'
  if (metal) return card === 'metal' ? 'exact' : scene ? 'clash' : 'near'
  if (seen === 'full_art_plain_bg') {
    // Un fondo liso con escena se contradice: no decide.
    if (read.hasSceneBackground) return null
    // Una Illustration Rare también cubre toda la carta: el lector vio lisa la de Armarouge.
    return card === 'plain' ? 'exact' : card === 'illustration' ? 'near' : scene ? 'clash' : 'near'
  }
  if (!scene) return 'clash'
  if (seen === 'trainer_gallery' || read.hasTrainerCharacter) return card === 'gallery' ? 'exact' : 'near'
  return card === 'gallery' ? 'near' : 'exact'
}

/** Un solo dígito de diferencia, el error típico con números plateados: `185` y `186`, no `100` y `116`. */
export function nearNumber(left: string, right: string): boolean {
  const [a, b] = [left, right].map((value) => /^([A-Za-z]*)0*(\d+)$/.exec(value.trim()))
  if (!a || !b || a[1]!.toLowerCase() !== b[1]!.toLowerCase()) return false
  const [x, y] = [a[2]!, b[2]!]
  if (Math.abs(Number(x) - Number(y)) === 1) return true
  return x.length === y.length && [...x].filter((digit, index) => digit !== y[index]).length === 1
}
