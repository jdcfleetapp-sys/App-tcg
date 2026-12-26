import { platform } from '../platform/platform.ts'
import type { CardLanguage } from '../pricing/priceEngine.ts'
import type { FeaturedCard } from './sets.ts'
import type { CardHit } from './tcgdex.ts'

/** Al recargar dentro de este plazo se muestra el mismo lote; `Mezclar` siempre pide otro. */
const FEATURED_TTL_MS = 30 * 60 * 1000
const FEATURED_KEY = 'app-tcg.exploreFeatured.v2'
const HITS_LIMIT = 20

export type FeaturedEntry = {
  language: CardLanguage
  seed: string
  at: number
  /** Cartas cuyo precio ya se actualizó contra su expansión. */
  quoted: string[]
  cards: FeaturedCard[]
}

const featuredMemory = new Map<string, FeaturedEntry>()
const hitsMemory = new Map<string, CardHit[]>()

function featuredKey(language: CardLanguage, seed: string): string {
  return `${language}:${seed}`
}

function isFresh(entry: FeaturedEntry): boolean {
  return Date.now() - entry.at < FEATURED_TTL_MS && entry.cards.length > 0
}

function readSessionEntry(): FeaturedEntry | null {
  try {
    const raw = platform().session()?.getItem(FEATURED_KEY)
    if (!raw) return null
    const entry = JSON.parse(raw) as Partial<FeaturedEntry> | null
    if (!entry || typeof entry.seed !== 'string' || typeof entry.at !== 'number' || !Array.isArray(entry.cards)) return null
    if (entry.language !== 'ES-LATAM' && entry.language !== 'EN' && entry.language !== 'JP') return null
    const full: FeaturedEntry = {
      language: entry.language,
      seed: entry.seed,
      at: entry.at,
      quoted: Array.isArray(entry.quoted) ? entry.quoted.filter((id) => typeof id === 'string') : [],
      cards: entry.cards,
    }
    return isFresh(full) ? full : null
  } catch {
    return null
  }
}

/** Último lote de la sesión para ese idioma, si sigue vigente. */
export function lastFeatured(language: CardLanguage): FeaturedEntry | null {
  const entry = readSessionEntry()
  return entry?.language === language ? entry : null
}

export function readFeatured(language: CardLanguage, seed: string): FeaturedEntry | null {
  const key = featuredKey(language, seed)
  const memory = featuredMemory.get(key)
  if (memory && isFresh(memory)) return memory
  const stored = readSessionEntry()
  if (!stored || featuredKey(stored.language, stored.seed) !== key) return null
  featuredMemory.set(key, stored)
  return stored
}

export function writeFeatured(entry: FeaturedEntry) {
  featuredMemory.set(featuredKey(entry.language, entry.seed), entry)
  try {
    platform().session()?.setItem(FEATURED_KEY, JSON.stringify(entry))
  } catch {
    // Sin almacenamiento de sesión queda la copia en memoria.
  }
}

export function readHits(key: string): CardHit[] | null {
  return hitsMemory.get(key) ?? null
}

export function writeHits(key: string, rows: CardHit[]) {
  hitsMemory.delete(key)
  hitsMemory.set(key, rows)
  const oldest = hitsMemory.keys().next()
  if (hitsMemory.size > HITS_LIMIT && !oldest.done) hitsMemory.delete(oldest.value)
}
