import type { CardLanguage } from '../pricing/priceEngine.ts'
import { getSetCards } from './sets.ts'
import { searchCards, searchJapaneseCards, type BilingualSet, type CardHit } from './tcgdex.ts'
import { hitFromSetCard, sameCollectorNumber } from '../scanner/matchPipeline.ts'

export type ExploreLanguage = 'western' | 'jp'

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function resolveSearch(query: string, sets: BilingualSet[]): { name: string; setId: string | null } {
  const trimmed = query.trim()
  const folded = fold(trimmed)
  if (folded.length < 2) return { name: trimmed, setId: null }
  let best: { set: BilingualSet; key: string } | null = null
  for (const set of sets) {
    for (const label of [set.nameEs, set.nameEn, set.id]) {
      const key = fold(label)
      if (key.length < 3) continue
      if (folded === key) return { name: '', setId: set.id }
      const contained = folded.endsWith(` ${key}`) || folded.startsWith(`${key} `)
      if (contained && (!best || key.length > best.key.length)) best = { set, key }
    }
  }
  if (!best) return { name: trimmed, setId: null }
  const name = trimmed
    .replace(new RegExp(best.set.nameEs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')
    .replace(new RegExp(best.set.nameEn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')
    .replace(new RegExp(`\\b${best.set.id}\\b`, 'i'), '')
    .trim()
  return { name, setId: best.set.id }
}

export async function fetchCardHits(
  query: string,
  sets: BilingualSet[],
  exploreLang: ExploreLanguage,
  cardLang: CardLanguage,
): Promise<CardHit[]> {
  const resolved = resolveSearch(query, sets)
  if (resolved.name.length < 2 && !resolved.setId) return []
  const catalogQuery = resolved.setId ? resolved.name : query.trim()
  if (catalogQuery.length < 2 && !resolved.setId) return []
  return exploreLang === 'jp'
    ? searchJapaneseCards(catalogQuery, resolved.setId)
    : searchCards(catalogQuery, resolved.setId, cardLang)
}

const PRINTED = /^(.*?)\s*#?([a-z]{0,4}\d{1,3}[a-z]?)\s*\/\s*[a-z]{0,3}?(\d{1,3})$/i
const NUMBER_ONLY = /^#?([a-z]{0,4}\d{1,3}[a-z]?)$/i
const MAX_SETS_BY_TOTAL = 8

/** La búsqueda de Explorar, más lo que se copia de una carta en la mano: `80/128`, `Pikachu 23/128` o `151 205`. */
export async function findPrintedCards(query: string, sets: BilingualSet[], language: CardLanguage): Promise<CardHit[]> {
  const text = query.trim().replace(/\s+/g, ' ')
  if (language === 'JP') return fetchCardHits(text, sets, 'jp', language)
  const printed = PRINTED.exec(text)
  if (printed) {
    const [, name = '', number = '', total = ''] = printed
    const ofTotal = sets.filter((set) => set.officialCount === Number(total) || set.cardCount === Number(total))
    const byNumber = async () => {
      const inSets = async (group: BilingualSet[]) =>
        (await Promise.all(group.slice(0, MAX_SETS_BY_TOTAL).map((set) => cardsByNumber(set, number, language)))).flat()
      // El denominador impreso es el oficial; el que suma las secretas solo vale si ninguna carta lo lleva.
      const official = await inSets(ofTotal.filter((set) => set.officialCount === Number(total)))
      return official.length > 0 ? official : inSets(ofTotal)
    }
    if (!name) return byNumber()
    const named = await fetchCardHits(name, sets, 'western', language)
    const hits = named.filter((hit) => sameCollectorNumber(hit.localId, number))
    const inTotal = (hit: CardHit) => ofTotal.some((set) => set.id === hit.setId)
    // Un número o un nombre mal leídos no dejan la búsqueda vacía: quedan las de ese nombre o la de ese número.
    if (hits.length === 0 && named.length === 0) return byNumber()
    const rows = hits.length > 0 ? hits : named
    return [...rows.filter(inTotal), ...rows.filter((hit) => !inTotal(hit))]
  }
  const resolved = resolveSearch(text, sets)
  const number = NUMBER_ONLY.exec(resolved.name)?.[1]
  const set = resolved.setId ? sets.find((item) => item.id === resolved.setId) : null
  if (set && number) return cardsByNumber(set, number, language)
  return fetchCardHits(text, sets, 'western', language)
}

async function cardsByNumber(set: BilingualSet, number: string, language: CardLanguage): Promise<CardHit[]> {
  const { cards } = await getSetCards(set.id).catch(() => ({ cards: [] }))
  return cards
    .filter((card) => sameCollectorNumber(card.localId, number))
    .map((card) => {
      const hit = hitFromSetCard(card, set.id, { es: set.nameEs || set.nameEn, en: set.nameEn })
      return language === 'EN' ? { ...hit, name: hit.nameEn, setName: set.nameEn } : hit
    })
}

function nameWords(value: string | null | undefined): string {
  return fold(value ?? '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

/** Primero las que se llaman igual que lo escrito y luego las que empiezan así: `Charizard ex` antes de `Mega-Charizard X ex`. */
export function exactNameFirst(hits: CardHit[], query: string, sets: BilingualSet[]): CardHit[] {
  const text = query.trim()
  const wanted = nameWords(PRINTED.exec(text)?.[1] || resolveSearch(text, sets).name.replace(/\s#?\d{1,3}$/, ''))
  if (!wanted) return hits
  const rank = (hit: CardHit) => {
    const names = [hit.name, hit.nameEn, hit.nameEs].map(nameWords)
    if (names.includes(wanted)) return 0
    return names.some((name) => name.startsWith(`${wanted} `)) ? 1 : 2
  }
  return hits
    .map((hit, index) => ({ hit, index, rank: rank(hit) }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .map((item) => item.hit)
}
