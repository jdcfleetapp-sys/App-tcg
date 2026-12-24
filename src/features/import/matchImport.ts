import { REPRINTED_NUMBERS } from '../../data/classicReprints'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { translateLatinPokemonQuery } from '../../data/pokemonNamesJa'
import { getSetCards, listJapaneseSetSeries, listSetSeries, type CatalogSet } from '../../services/sets'
import { searchCards, type CardHit } from '../../services/tcgdex'
import {
  baseCardName,
  CLASSIC_25TH_SETS,
  CLASSIC_30TH_SETS,
  codeScore,
  decideMatch,
  hitFromSetCard,
  hitNames,
  loadSetAbbreviation,
  loadSetNameHits,
  matchJapaneseScan,
  sameCollectorNumber,
  type ScanRead,
} from '../scanner/matchScan'
import { eachLimited } from '../scanner/pageBox'
import type { ImportRow } from './importRows'
import { resolveSetIds } from './resolveSet'

export type ImportMatch = {
  row: ImportRow
  candidates: CardHit[]
  /** La mejor opción; null si ninguna coincide en lo que se leyó. */
  suggestedId: string | null
  /** Solo hay una carta posible: no hace falta preguntar. */
  certain: boolean
}

const MAX_CANDIDATES = 12
const PARALLEL = 6

type Catalog = { western: CatalogSet[]; japanese: CatalogSet[]; search: (name: string) => Promise<CardHit[]> }

/** Busca cada fila en el catálogo. Una fila que falla por la red queda sin emparejar, con el motivo. */
export async function matchRows(
  rows: ImportRow[],
  onProgress: (done: number, total: number) => void,
  cancelled: () => boolean = () => false,
): Promise<ImportMatch[]> {
  const catalog = await openCatalog(rows.some((row) => row.language === 'JP'))
  const matches: ImportMatch[] = new Array(rows.length)
  let done = 0
  await eachLimited(rows.map((row, index) => ({ row, index })), PARALLEL, async ({ row, index }) => {
    if (cancelled()) return
    matches[index] = await matchRow(row, catalog)
      .then((match) => ({ ...match, candidates: match.candidates.map((hit) => asPrinted(hit, catalog)) }))
      .catch(() => ({
      ...unmatched(row),
      row: { ...row, problem: 'No pude consultar el catálogo. Intenta otra vez.' },
    }))
    done += 1
    onProgress(done, rows.length)
  })
  return matches.filter(Boolean)
}

async function openCatalog(japanese: boolean): Promise<Catalog> {
  const [western, jp] = await Promise.all([
    listSetSeries().catch(() => []),
    japanese ? listJapaneseSetSeries().catch(() => []) : Promise.resolve([]),
  ])
  // Una colección repite mucho los nombres: cada uno se pide una sola vez por importación.
  const searches = new Map<string, Promise<CardHit[]>>()
  return {
    western: western.flatMap((serie) => serie.sets),
    japanese: jp.flatMap((serie) => serie.sets),
    search(name) {
      const key = name.toLowerCase()
      const known = searches.get(key)
      if (known) return known
      const request = searchCards(name)
      searches.set(key, request)
      return request
    },
  }
}

/** El denominador impreso en la carta es el oficial; el del catálogo suma las secretas. */
function asPrinted(hit: CardHit, catalog: Catalog): CardHit {
  const official = isJapaneseCardId(hit.id) ? null : catalog.western.find((set) => set.id === hit.setId)?.cardCountOfficial
  if (!official || !/^\d+$/.test(hit.localId)) return hit
  return { ...hit, numberLabel: `${hit.localId.padStart(3, '0')}/${official}` }
}

function unmatched(row: ImportRow): ImportMatch {
  return { row, candidates: [], suggestedId: null, certain: false }
}

async function matchRow(row: ImportRow, catalog: Catalog): Promise<ImportMatch> {
  if (row.problem) return unmatched(row)
  if (row.language === 'JP') return matchJapanese(row, catalog)

  const setIds = row.setName ? resolveSetIds(row.setName, catalog.western) : []
  const scan = readOf(row, setIds)
  const inSets = await cardsOfSets(setIds, catalog)
  const named = inSets.filter((hit) => sameName(row.name, hit))
  const numbered = row.number ? inSets.filter((hit) => sameCollectorNumber(hit.localId, row.number!)) : []

  // Con la expansión escrita basta su lista de cartas: el número y el nombre se confirman entre sí.
  const direct = numbered.filter((hit) => !row.name || sameName(row.name, hit))
  if (direct.length > 0) {
    const match = await decideMatch(scan, { numbered: direct, byName: named })
    return {
      row,
      candidates: match.candidates.slice(0, MAX_CANDIDATES),
      suggestedId: match.selected?.id ?? null,
      certain: direct.length === 1 && match.confidence === 'high' && Boolean(row.name),
    }
  }
  if (!row.number && named.length > 0) {
    return { row, candidates: named.slice(0, MAX_CANDIDATES), suggestedId: named[0]!.id, certain: named.length === 1 }
  }

  const byName = await searchByName(row.name, catalog)
  const sameNumber = row.number ? byName.filter((hit) => sameCollectorNumber(hit.localId, row.number!)) : []
  const reprinted =
    sameNumber.length > 0 && isReprinted(row)
      ? await Promise.all([loadSetNameHits(row.name, CLASSIC_30TH_SETS), loadSetNameHits(row.name, CLASSIC_25TH_SETS)])
      : [[], []]
  const match = await decideMatch(scan, {
    numbered: sameNumber,
    byName: [...named, ...numbered, ...byName],
    thirtieth: reprinted[0],
    twentyFifth: reprinted[1],
  })
  const candidates = match.candidates.slice(0, MAX_CANDIDATES)
  const selected = match.selected
  if (!selected || sameNumber.length === 0) {
    // Hay cartas con ese nombre, pero ninguna con ese número: no se sugiere una al azar.
    return { row, candidates, suggestedId: null, certain: false }
  }
  const clear = match.confidence === 'high' || (match.printed.length === 1 && match.printed[0] === selected)
  const hinted = await hintAgrees(row, selected, setIds)
  const ambiguousReprint = reprinted.some((hits) => hits.length > 0) && hinted !== true
  return {
    row,
    candidates,
    suggestedId: selected.id,
    certain: clear && hinted !== false && !ambiguousReprint && sameName(row.name, selected),
  }
}

/** Si la expansión escrita es la de esa carta. Null si no se escribió ninguna. */
async function hintAgrees(row: ImportRow, hit: CardHit, setIds: string[]): Promise<boolean | null> {
  if (setIds.length > 0) return setIds.includes(hit.setId)
  if (row.setCode) return codeScore(row.setCode, hit.setId, await loadSetAbbreviation(hit.setId), [hit.setNameEn, hit.setNameEs]) > 0
  return row.setName ? false : null
}

function isReprinted(row: ImportRow): boolean {
  if (row.total) return REPRINTED_NUMBERS.has(`${row.number}/${row.total}`)
  return [...REPRINTED_NUMBERS].some((printed) => printed.startsWith(`${row.number}/`))
}

async function searchByName(name: string, catalog: Catalog): Promise<CardHit[]> {
  if (name.length < 2) return []
  const direct = await catalog.search(name)
  if (direct.length > 0) return direct
  // `Charizard-EX` y `Charizard EX`, `Umbreon Gold Star`: se prueba con el nombre del Pokémon.
  const base = baseCardName(name).replace(/\b(v|vmax|vstar|break|star|gold)\b/g, ' ').replace(/\s+/g, ' ').trim()
  if (base.length < 2 || base === name.toLowerCase()) return []
  return (await catalog.search(base)).filter((hit) => sameName(name, hit) || baseCardName(hit.nameEn || hit.name).includes(base))
}

async function cardsOfSets(setIds: string[], catalog: Catalog): Promise<CardHit[]> {
  const groups = await Promise.all(
    setIds.slice(0, 12).map(async (setId) => {
      const set = catalog.western.find((item) => item.id === setId)
      const { cards } = await getSetCards(setId, { nameEn: set?.nameEn, searchTerms: set?.searchTerms })
      return cards.map((card) => hitFromSetCard(card, setId, set && { es: set.nameLatam, en: set.nameEn }))
    }),
  )
  return groups.flat()
}

/** Mismo nombre, o uno contiene completo al otro: `Boss's Orders` y `Boss's Orders (Giovanni)`. */
export function sameName(name: string, hit: CardHit): boolean {
  const wanted = baseCardName(name)
  if (!wanted) return false
  return hitNames(hit).some((candidate) => {
    const found = baseCardName(candidate)
    return found !== '' && (found === wanted || ` ${found} `.includes(` ${wanted} `) || ` ${wanted} `.includes(` ${found} `))
  })
}

function readOf(row: ImportRow, setIds: string[]): ScanRead {
  return {
    game: 'pokemon',
    name: row.name,
    number: row.number,
    totalInSet: row.total,
    setCode: row.setCode,
    setIds,
    hp: null,
    firstAttack: null,
    visualRarity: null,
    stamp: null,
    language: row.language,
    nameJa: null,
    remaining: null,
    unlimited: true,
  }
}

async function matchJapanese(row: ImportRow, catalog: Catalog): Promise<ImportMatch> {
  const setIds = row.setName ? resolveSetIds(row.setName.replace(/^[a-z0-9]+\s*:\s*/i, ''), catalog.japanese) : []
  const setCode = row.setCode ?? (setIds.length === 1 ? setIds[0]! : null)
  const match = await matchJapaneseScan({ ...readOf(row, []), setCode })
  const selected = match.selected
  const numberMatches = selected != null && row.number != null && sameCollectorNumber(selected.localId, row.number)
  const japanese = translateLatinPokemonQuery(row.name)
  const named =
    selected != null && (sameName(row.name, selected) || hitNames(selected).some((name) => Boolean(japanese) && name.includes(japanese)))
  const rightSet = selected != null && setCode != null && selected.setId.toLowerCase() === setCode.toLowerCase()
  return {
    row,
    candidates: match.candidates.slice(0, MAX_CANDIDATES),
    suggestedId: numberMatches ? selected.id : null,
    certain: match.confidence === 'high' && numberMatches && named && rightSet,
  }
}
