import type { CatalogSet } from '../../services/sets'
import { fold } from './importRows'

const PROMO_SETS: [RegExp, string][] = [
  [/\bsv|scarlet|escarlata/, 'svp'],
  [/\bswsh|sword|espada/, 'swshp'],
  [/\bsm\b|\bsun\b|\bsol\b/, 'smp'],
  [/\bxy/, 'xyp'],
  [/\bbw|black white|negro/, 'bwp'],
  [/\bhgss|heartgold/, 'hgssp'],
  [/\bdp\b|diamond|diamante/, 'dpp'],
  [/\bnintendo/, 'np'],
  [/\bwizards|\bwotc/, 'basep'],
  [/\bme\b|\bmep\b|mega evol|megaevol/, 'mep'],
]
const SERIES = /^(?:scarlet (?:and )?violet|sword (?:and )?shield|sun (?:and )?moon|black (?:and )?white|mega evolution|escarlata y purpura|espada y escudo|sol y luna)\s+/

/** Las formas en que cada tienda escribe una expansión: `SV: Scarlet & Violet 151`, `Pokemon Evolving Skies`. */
export function setNameKeys(value: string): string[] {
  const keys = new Set<string>()
  const add = (text: string) => {
    let key = fold(text.replace(/&/g, ' ').replace(/\b(shadowless|unlimited|1st edition)\b/gi, ' '))
    for (let step = 0; key && step < 4; step += 1) {
      keys.add(key)
      const next = key.replace(/^(?:pokemon|japanese|tcg)\s+/, '').replace(SERIES, '')
      if (next === key) break
      key = next
    }
  }
  add(value)
  const prefixed = /^\s*[a-z]{1,5}[\d.]*[a-z]?\s*(?::|\s-\s)\s*(.+)$/i.exec(value)
  if (prefixed) add(prefixed[1]!)
  return [...keys]
}

/** Expansiones que corresponden al nombre leído, con sus subseries (Trainer Gallery, Shiny Vault). Vacío si no se reconoce. */
export function resolveSetIds(name: string, sets: CatalogSet[]): string[] {
  const found = findSetIds(name, sets)
  const extra = sets.map((set) => set.id).filter((id) => found.some((base) => /^(?:tg|gg|sv|cc)$/.test(id.slice(base.length)) && id.startsWith(base)))
  return [...new Set([...found, ...extra])]
}

function findSetIds(name: string, sets: CatalogSet[]): string[] {
  const keys = setNameKeys(name)
  if (keys.length === 0) return []
  const exact = (key: string) =>
    sets
      .filter((set) => fold(set.id) === key || [set.nameEn, set.nameLatam, set.nameSpain].some((label) => setNameKeys(label ?? '')[0] === key))
      .map((set) => set.id)
  for (const key of keys) {
    const found = exact(key)
    if (found.length > 0) return found
  }
  if (keys.some((key) => /\bpromos?\b/.test(key))) {
    const text = fold(name)
    const promo = PROMO_SETS.find(([pattern]) => pattern.test(text))?.[1]
    const known = promo ? [promo] : PROMO_SETS.map(([, id]) => id)
    return known.filter((id) => sets.some((set) => set.id === id))
  }
  // `Base` por Base Set, `Expedition` por Expedition Base Set.
  for (const key of keys) {
    const found = exact(`${key} base set`).concat(exact(`${key} set`))
    if (found.length > 0) return found
  }
  return []
}
