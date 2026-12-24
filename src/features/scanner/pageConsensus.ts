import { getBilingualSets, type CardHit } from '../../services/tcgdex'
import {
  anniversaryOf,
  codeScore,
  hydrateMatch,
  isAnniversarySet,
  loadSetAbbreviation,
  loadSetNameHits,
  rankByHints,
  sameCollectorNumber,
  totalScore,
  yearOfSet,
  type ScanMatch,
  type ScanRead,
} from './matchScan'

export type PageCard = { read: ScanRead; match: ScanMatch }

const MIN_VOTES = 3

/** `30th` y `30th-c` llevan el mismo sello: cuentan juntas. */
function familyOf(setId: string): string {
  return isAnniversarySet(setId) ? `sello-${yearOfSet(setId)}` : setId
}

/**
 * El set, o los del mismo sello, de al menos la mitad de la página y tres cartas. Cuentan las confirmadas y
 * las que muestran su sello aunque no se lea el número. Una lectura repetida no vota: pudo copiar a la vecina.
 */
export function dominantSets(cards: PageCard[]): string[] {
  const votes = new Map<string, Map<string, number>>()
  for (const { read, match } of cards) {
    const setId = match.selected?.setId
    if (!setId || read.repeated) continue
    const year = anniversaryOf(read.stamp)
    const stamped = year != null && isAnniversarySet(setId) && yearOfSet(setId) === year
    if (match.confidence !== 'high' && !stamped) continue
    const sets = votes.get(familyOf(setId)) ?? new Map<string, number>()
    sets.set(setId, (sets.get(setId) ?? 0) + 1)
    votes.set(familyOf(setId), sets)
  }
  const ranked = [...votes.values()]
    .map((sets) => ({ sets, count: [...sets.values()].reduce((sum, count) => sum + count, 0) }))
    .sort((left, right) => right.count - left.count)
  const [first, second] = ranked
  if (!first || first.count < MIN_VOTES || first.count * 2 < cards.length || second?.count === first.count) return []
  return [...first.sets].sort((left, right) => right[1] - left[1]).map(([setId]) => setId)
}

/**
 * Lleva al set de la página las cartas dudosas, que por el brillo cayeron en otra expansión. Una carta con
 * sello, denominador, código o número legibles de otro set no se toca. Null donde no hay nada que cambiar.
 */
export async function settleSets(cards: PageCard[]): Promise<(ScanMatch | null)[]> {
  const setIds = dominantSets(cards)
  if (setIds.length === 0) return cards.map(() => null)
  const sets = await getBilingualSets().catch(() => [])
  const infoOf = (setId: string) => sets.find((set) => set.id === setId)
  const abbreviations = await Promise.all(setIds.map(loadSetAbbreviation))
  const taken = new Set(cards.filter(({ match }) => match.confidence === 'high').map(({ match }) => match.selected?.id))

  const totalIn = (read: ScanRead, setId: string) =>
    totalScore(read, setId, infoOf(setId)?.officialCount ?? null, infoOf(setId)?.cardCount ?? null)

  /** Lo impreso dice con claridad que es de otra expansión. */
  const belongsElsewhere = (read: ScanRead, selected: CardHit | null): boolean => {
    if (read.totalInSet && !setIds.some((setId) => totalIn(read, setId) > 0)) {
      const printed = selected != null && totalIn(read, selected.setId) > 0 && sameCollectorNumber(selected.localId, read.number ?? '')
      if (printed || !read.unsure) return true
    }
    if (!read.setCode || read.unsure) return false
    return !setIds.some((setId, index) => codeScore(read.setCode, setId, abbreviations[index] ?? null, [infoOf(setId)?.nameEn, infoOf(setId)?.nameEs]) > 0)
  }

  return Promise.all(
    cards.map(async ({ read, match }) => {
      const selected = match.selected
      if (match.confidence === 'high' || read.stamp || read.nameJa || read.language === 'JP' || !read.name) return null
      if (selected && setIds.includes(selected.setId)) return null
      if (belongsElsewhere(read, selected)) return null
      const hits = (await loadSetNameHits(read.name, setIds).catch(() => [])).map((hit) => {
        const info = infoOf(hit.setId)
        return info ? { ...hit, setName: info.nameEs || info.nameEn, setNameEs: info.nameEs ?? null, setNameEn: info.nameEn ?? null } : hit
      })
      if (hits.length === 0) return null
      const numbered = read.number ? hits.find((hit) => sameCollectorNumber(hit.localId, read.number ?? '')) : undefined
      // Un número legible que existe en otra expansión y no en la de la página también es evidencia.
      if (!numbered && !read.unsure && read.number && selected && sameCollectorNumber(selected.localId, read.number)) return null
      const freeFirst = [...hits.filter((hit) => !taken.has(hit.id)), ...hits.filter((hit) => taken.has(hit.id))]
      const ranked = numbered ? [numbered, ...freeFirst.filter((hit) => hit !== numbered)] : await rankByHints(freeFirst, read)
      const known = new Set(ranked.map((hit) => hit.id))
      return hydrateMatch({
        selected: ranked[0]!,
        confidence: numbered && !read.unsure && !read.stampUnsure ? 'high' : 'review',
        candidates: [...ranked.slice(0, 5), ...match.candidates.filter((hit) => !known.has(hit.id))].slice(0, 12),
      })
    }),
  )
}
