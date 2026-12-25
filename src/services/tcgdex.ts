import { printedNumber } from '../lib/collectorNumber'
import type { CardLanguage, PriceConfidence } from '../engine/priceEngine'
import {
  declaredVariantIds,
  extractVariantPrices,
  mergeMarketPrices,
  parseStoredVariants,
  preferredVariant,
  type CardVariantPrice,
  type VariantSource,
} from './cardVariants'
import { CATALOG_TTL_MS } from '../lib/appCache'
import { fetchWithTimeout } from '../lib/fetchWithTimeout'
import { invokeFunction } from '../lib/invokeFunction'
import { dedupe } from '../lib/inflight'
import { requestPriceRefresh } from './refreshPrices'
import { cardImageFromTcgcsv, listJapaneseSetSeries, listDatedSetSeries, loadSetCardImages, loadSetQuotes, quoteForCard } from './sets'
import { supabase } from '../lib/supabase'
import { foldText, isPocketCard, needsMarketArt, setIdOf } from '../lib/cardIdentity'
import { availableArt, cardAssetUrl, galleryAsset, resolveCardImageCandidates } from '../lib/cardImages'
import { catalogCardId, isJapaneseCardId, toJapaneseCardId } from '../lib/cardLanguage'
import { hasJapaneseScript, readableJapaneseCardName, translateLatinPokemonQuery } from '../data/pokemonNamesJa'
import { readableJapaneseSetName } from '../data/japaneseSetNames'

const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const SETS_TTL_MS = CATALOG_TTL_MS
export type { CardVariantPrice } from './cardVariants'

export type CardHit = {
  id: string
  name: string
  nameEn: string
  nameEs: string | null
  localId: string
  numberLabel: string
  setId: string
  setName: string
  setNameEs: string | null
  setNameEn: string | null
  imageUrl: string | null
  imageFallbackUrl: string | null
  imageEs: string | null
  imageEn: string | null
  imageMarket?: string | null
  nameJa?: string | null
}

export type CardDetail = {
  id: string
  nameEn: string
  nameEs: string | null
  setName: string
  setNameEs: string | null
  setNameEn: string | null
  localId: string
  numberLabel: string
  rarity: string
  imageUrl: string | null
  imageFallbackUrl: string | null
  nameJa?: string | null
  tcgUsd: number | null
  cmEur: number | null
  variants: CardVariantPrice[]
  declaredVariants: string[]
  priceSource: 'tcgcsv' | 'tcgdex'
}

export type BilingualSet = {
  id: string
  nameEs: string
  nameEn: string
  logo: string | null
  cardCount: number | null
  /** Total impreso en la carta (sin secretas): el 165 de `1/165`. */
  officialCount: number | null
}

type RawSet = {
  id: string
  name?: string
  logo?: string
  symbol?: string
  cardCount?: { total?: number; official?: number }
}

type ParsedQuery = {
  name: string
  localId: string | null
  cardId: string | null
  filters: string[]
}

type TcgdexListItem = {
  id: string
  localId?: string
  name?: string
  image?: string
}

type TcgdexCard = TcgdexListItem &
  VariantSource & {
    rarity?: string
    set?: { id?: string; name?: string; cardCount?: { total?: number; official?: number } }
  }

type CacheRow = {
  card_id: string
  name_en: string
  name_es: string | null
  set_name: string | null
  local_id: string | null
  rarity: string | null
  image_url: string | null
  tcg_usd: number | string | null
  cm_eur: number | string | null
  confidence: PriceConfidence | null
  variants_pricing: unknown
  updated_at: string
}

let setsMemory: { savedAt: number; sets: BilingualSet[] } | null = null

const SEARCH_ALIASES: Record<string, string[]> = {
  '30th': ['30th', '30 aniversario', '30 anniversary', 'celebration', 'celebracion'],
  silver: ['silver', 'plateada', 'plateado'],
}

export function foldSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function matchesSearchQuery(query: string, fields: Array<string | null | undefined>): boolean {
  const tokens = foldSearchText(query).split(' ').filter(Boolean)
  if (tokens.length === 0) return true
  const haystack = foldSearchText(fields.filter((field): field is string => Boolean(field?.trim())).join(' '))
  return tokens.every((token) => tokenMatches(token, haystack))
}

function tokenMatches(token: string, haystack: string): boolean {
  if (haystack.includes(token)) return true
  return (SEARCH_ALIASES[token] ?? []).some((alias) => haystack.includes(alias))
}

function hitMatchesFilters(
  filters: string[],
  hit: {
    name: string
    nameEn?: string | null
    nameEs?: string | null
    nameJa?: string | null
    localId: string
    numberLabel: string
    setId: string
    setName: string
    setNameEs?: string | null
    setNameEn?: string | null
  },
): boolean {
  if (filters.length === 0) return true
  return matchesSearchQuery(filters.join(' '), [
    hit.name,
    hit.nameEn,
    hit.nameEs,
    hit.nameJa,
    hit.localId,
    hit.numberLabel,
    hit.setId,
    hit.setName,
    hit.setNameEs,
    hit.setNameEn,
  ])
}

export function parseCardQuery(query: string): ParsedQuery {
  const trimmed = query.trim().replace(/\s+/g, ' ')
  const idMatch = trimmed.match(/^([a-z0-9]+)-([a-z0-9]+)$/i)
  // Un id siempre lleva un número (`svp-027`); `Jangmo-o`, `Ho-Oh` y `Porygon-Z` son nombres.
  if (idMatch && /\d/.test(trimmed)) {
    return { name: '', localId: idMatch[2] ?? null, cardId: trimmed.toLowerCase(), filters: [] }
  }
  const tokens = trimmed.split(' ').filter(Boolean)
  if (tokens.length <= 1) return { name: trimmed, localId: null, cardId: null, filters: [] }
  return { name: tokens[0] ?? '', localId: null, cardId: null, filters: tokens.slice(1) }
}

function positive(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value) : value
  if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric <= 0) return null
  return numeric
}

function sizedAsset(base: string | null | undefined, size: 'low' | 'high'): string | null {
  if (!base) return null
  const trimmed = base.replace(/\/+$/, '').replace(/\/(?:low|high)\.(?:webp|png|jpe?g)$/i, '')
  return `${trimmed}/${size}.webp`
}

function withAssetLang(url: string, lang: 'es' | 'en'): string {
  return url.replace(/:\/\/assets\.tcgdex\.net\/(?:es|en)\//, `://assets.tcgdex.net/${lang}/`)
}

function assetPair(
  esBase: string | null | undefined,
  enBase: string | null | undefined,
  size: 'low' | 'high',
): { imageUrl: string | null; imageFallbackUrl: string | null } {
  const spanish = sizedAsset(esBase, size)
  const english = sizedAsset(enBase, size) ?? (spanish ? withAssetLang(spanish, 'en') : null)
  const fallback = english && english !== spanish ? english : null
  return { imageUrl: spanish, imageFallbackUrl: fallback }
}

function sameLocalId(cardLocalId: string, wanted: string): boolean {
  if (cardLocalId.toLowerCase() === wanted.toLowerCase()) return true
  if (!/^\d+$/.test(cardLocalId) || !/^\d+$/.test(wanted)) return false
  return Number(cardLocalId) === Number(wanted)
}

const jsonMemory = new Map<string, { savedAt: number; value: unknown }>()

async function fetchJson<T>(url: string): Promise<T | null> {
  return dedupe(`json:${url}`, async () => {
    const cached = jsonMemory.get(url)
    if (cached && Date.now() - cached.savedAt < SETS_TTL_MS) return cached.value as T | null
    const response = await fetchWithTimeout(url)
    if (response.status === 404) {
      jsonMemory.set(url, { savedAt: Date.now(), value: null })
      return null
    }
    if (!response.ok) throw new Error(`TCGdex respondió ${response.status}`)
    const value = (await response.json()) as T
    jsonMemory.set(url, { savedAt: Date.now(), value })
    return value
  })
}

function isPocketSet(set: { id: string; logo?: string | null; symbol?: string | null }): boolean {
  if (/^(?:tcgp|a[123]|p-a)/i.test(set.id)) return true
  const art = `${set.logo ?? ''} ${set.symbol ?? ''}`
  return /\/tcgp\//i.test(art)
}

function readStoredSets(): { savedAt: number; sets: BilingualSet[] } | null {
  return setsMemory?.sets.length ? setsMemory : null
}

function writeStoredSets(value: { savedAt: number; sets: BilingualSet[] }) {
  if (value.sets.length === 0) return
  setsMemory = value
}

function mergeSet(english: RawSet | undefined, spanish: RawSet | undefined): BilingualSet {
  const id = english?.id ?? spanish?.id ?? ''
  const nameEn = english?.name?.trim() || spanish?.name?.trim() || id
  const nameEs = spanish?.name?.trim() || nameEn
  return {
    id,
    nameEs,
    nameEn,
    logo: english?.logo || spanish?.logo || english?.symbol || spanish?.symbol || null,
    cardCount:
      positive(english?.cardCount?.total) ??
      positive(spanish?.cardCount?.total) ??
      positive(english?.cardCount?.official) ??
      positive(spanish?.cardCount?.official),
    officialCount: positive(english?.cardCount?.official) ?? positive(spanish?.cardCount?.official),
  }
}

async function refreshBilingualSets(): Promise<BilingualSet[]> {
  return dedupe('bilingual-sets', async () => {
    const [english, spanish] = await Promise.all([
      fetchJson<RawSet[]>('https://api.tcgdex.net/v2/en/sets'),
      fetchJson<RawSet[]>('https://api.tcgdex.net/v2/es/sets'),
    ])
    const spanishById = new Map((spanish ?? []).map((set) => [set.id, set]))
    const seen = new Set<string>()
    const sets: BilingualSet[] = []

    for (const row of english ?? []) {
      if (isPocketSet(row)) continue
      seen.add(row.id)
      sets.push(mergeSet(row, spanishById.get(row.id)))
    }
    for (const row of spanish ?? []) {
      if (seen.has(row.id) || isPocketSet(row)) continue
      sets.push(mergeSet(undefined, row))
    }

    if (sets.length === 0) throw new Error('No pude consultar las expansiones.')
    sets.sort((a, b) => a.nameEs.localeCompare(b.nameEs, 'es'))
    setsMemory = { savedAt: Date.now(), sets }
    writeStoredSets(setsMemory)
    return sets
  })
}

export async function getBilingualSets(): Promise<BilingualSet[]> {
  if (setsMemory?.sets.length) {
    if (Date.now() - setsMemory.savedAt >= SETS_TTL_MS) void refreshBilingualSets().catch(() => undefined)
    return setsMemory.sets
  }
  const stored = readStoredSets()
  if (stored?.sets.length) {
    setsMemory = stored
    if (Date.now() - stored.savedAt >= SETS_TTL_MS) void refreshBilingualSets().catch(() => undefined)
    return stored.sets
  }
  return refreshBilingualSets()
}

const ACCENTED: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', n: 'ñ' }
const MAX_ACCENTABLE = 8

/**
 * TCGdex distingue acentos: `flabebe` no encuentra `Flabébé`. Acepta varias grafías separadas por `|`, así que
 * una sola consulta lleva la palabra sin acentos y con uno o dos (`Flabébé` es la que más tiene).
 */
export function accentSpellings(name: string): string[] {
  const plain = foldSearchText(name)
  const places = [...plain].flatMap((letter, index) => (ACCENTED[letter] ? [index] : []))
  const accent = (...at: number[]) => [...plain].map((letter, index) => (at.includes(index) ? ACCENTED[letter] : letter)).join('')
  const spellings = [name.toLowerCase(), plain, ...places.map((place) => accent(place))]
  if (places.length <= MAX_ACCENTABLE) {
    places.forEach((first, order) => places.slice(order + 1).forEach((second) => spellings.push(accent(first, second))))
  }
  return [...new Set(spellings)]
}

async function searchLanguage(lang: 'es' | 'en' | 'ja', parsed: ParsedQuery, setId: string | null) {
  const url = new URL(`https://api.tcgdex.net/v2/${lang}/cards`)
  if (parsed.cardId) url.searchParams.set('id', parsed.cardId)
  else if (parsed.name) url.searchParams.set('name', lang === 'ja' ? parsed.name : accentSpellings(parsed.name).join('|'))
  if (parsed.localId && !parsed.cardId) url.searchParams.set('localId', parsed.localId)
  if (setId) url.searchParams.set('set', setId)
  const rows = (await fetchJson<TcgdexListItem[]>(url.toString())) ?? []
  return rows.filter((row) => !isPocketCard(row) && !/^CS/i.test(setIdOf(row.id, row.localId ?? '')))
}

async function japaneseCatalogIndex(): Promise<{ id: string; name: string; cardCount: number | null; printedTotal: number | null; releaseDate: string | null }[]> {
  try {
    return (await listJapaneseSetSeries()).flatMap((serie) =>
      serie.sets.map((set) => ({
        id: set.id,
        name: readableJapaneseSetName(set.id, set.nameLatam),
        cardCount: set.cardCountTotal ?? set.cardCountOfficial,
        printedTotal: set.cardCountOfficial ?? set.cardCountTotal,
        releaseDate: set.releaseDate,
      })),
    )
  } catch {
    return []
  }
}

async function westernReleaseDates(): Promise<Map<string, string>> {
  try {
    const series = await listDatedSetSeries()
    return new Map(series.flatMap((serie) => serie.sets.map((set) => [set.id, set.releaseDate ?? ''] as const)))
  } catch {
    return new Map()
  }
}

function compareSearchHits(
  left: { id: string; name: string; nameEn?: string; nameEs?: string | null; localId: string; setId: string; imageUrl: string | null },
  right: { id: string; name: string; nameEn?: string; nameEs?: string | null; localId: string; setId: string; imageUrl: string | null },
  dates: Map<string, string>,
  parsed: ParsedQuery,
): number {
  const rankLeft = searchRank(
    { id: left.id, localId: left.localId, nameEn: left.nameEn || left.name, nameEs: left.nameEs ?? null, imageEs: null, imageEn: null },
    parsed,
  )
  const rankRight = searchRank(
    { id: right.id, localId: right.localId, nameEn: right.nameEn || right.name, nameEs: right.nameEs ?? null, imageEs: null, imageEn: null },
    parsed,
  )
  if (rankLeft !== rankRight) return rankLeft - rankRight
  const dateLeft = dates.get(left.setId) ?? ''
  const dateRight = dates.get(right.setId) ?? ''
  if (dateLeft !== dateRight) return dateRight.localeCompare(dateLeft)
  if (Boolean(left.imageUrl) !== Boolean(right.imageUrl)) return Number(Boolean(right.imageUrl)) - Number(Boolean(left.imageUrl))
  return left.name.localeCompare(right.name, 'es')
}

function findJapaneseSetId(token: string, catalog: { id: string }[]): string | null {
  const wanted = token.trim().toLowerCase()
  if (!wanted) return null
  return catalog.find((set) => set.id.toLowerCase() === wanted)?.id ?? null
}

async function prepareJapaneseSearch(
  query: string,
  setId: string | null,
): Promise<{ parsed: ParsedQuery; expansion: string | null; total: number | null }> {
  const trimmed = query.trim().replace(/\s+/g, ' ')
  const catalog = await japaneseCatalogIndex()
  const slash = trimmed.match(/^#?(\d+)\s*\/\s*(\d+)$/)
  if (slash) {
    return {
      parsed: { name: '', localId: String(Number(slash[1])), cardId: null, filters: [] },
      expansion: setId,
      total: Number(slash[2]),
    }
  }
  const setNumber = trimmed.match(/^([A-Za-z0-9.]+)\s+#?(\d+)(?:\s*\/\s*\d+)?$/)
  if (setNumber) {
    const found = findJapaneseSetId(setNumber[1] ?? '', catalog)
    if (found) {
      return {
        parsed: { name: '', localId: String(Number(setNumber[2])), cardId: null, filters: [] },
        expansion: found,
        total: null,
      }
    }
  }
  const dashed = trimmed.match(/^([A-Za-z0-9.]+)-([A-Za-z0-9]+)$/)
  if (dashed) {
    const found = findJapaneseSetId(dashed[1] ?? '', catalog)
    if (found) {
      const local = dashed[2] ?? ''
      const localId = /^\d+$/.test(local) ? String(Number(local)) : local
      return {
        parsed: { name: '', localId, cardId: `${found}-${local}`, filters: [] },
        expansion: found,
        total: null,
      }
    }
  }
  const parsed = parseCardQuery(trimmed)
  const name =
    parsed.name && !hasJapaneseScript(parsed.name) ? translateLatinPokemonQuery(parsed.name) : parsed.name
  return { parsed: { ...parsed, name }, expansion: setId, total: null }
}

export async function searchJapaneseCards(query: string, setId?: string | null): Promise<CardHit[]> {
  const expansion = setId?.trim() || null
  const prepared = await prepareJapaneseSearch(query, expansion)
  if (!prepared.expansion && !prepared.parsed.cardId && !prepared.parsed.localId && prepared.parsed.name.length < 2) return []
  return dedupe(
    `search-jp:${prepared.expansion ?? ''}:${prepared.parsed.cardId ?? ''}:${prepared.parsed.name}:${prepared.parsed.localId ?? ''}:${prepared.parsed.filters.join(',')}:${prepared.total ?? ''}`,
    () => runJapaneseSearch(prepared.parsed, prepared.expansion, prepared.total),
  )
}

async function runJapaneseSearch(parsed: ParsedQuery, expansion: string | null, total: number | null): Promise<CardHit[]> {
  const rows = await searchLanguage('ja', parsed, expansion)
  const catalog = await japaneseCatalogIndex()
  const filtered =
    total == null
      ? rows
      : rows.filter((row) => {
          const setKey = setIdOf(row.id, row.localId ?? '')
          const set = catalog.find((item) => item.id === setKey)
          return set?.cardCount == null || set.cardCount === total || set.printedTotal === total
        })
  const setsById = new Map(catalog.map((set) => [set.id, set]))
  const dates = new Map(catalog.map((set) => [set.id, set.releaseDate ?? '']))
  return filtered
    .map((row) => {
      const localId = row.localId ?? ''
      const setKey = setIdOf(row.id, localId)
      const setInfo = setsById.get(setKey)
      const printed = row.name?.trim() || row.id
      const name = readableJapaneseCardName(printed)
      const image = row.image ?? null
      const setName = readableJapaneseSetName(setKey, setInfo?.name)
      return {
        id: toJapaneseCardId(row.id),
        name,
        nameEn: name,
        nameEs: name,
        nameJa: printed,
        localId,
        numberLabel: printedNumber(localId, setInfo?.printedTotal ?? null, setKey),
        setId: setKey,
        setName,
        setNameEs: setName,
        setNameEn: setName,
        imageUrl: image ? `${image.replace(/\/+$/, '')}/low.webp` : null,
        imageFallbackUrl: image ? `${image.replace(/\/+$/, '')}/low.png` : null,
        imageEs: image,
        imageEn: image,
      }
    })
    .filter((hit) => hitMatchesFilters(parsed.filters, hit))
    .sort((left, right) => compareSearchHits(left, right, dates, parsed))
}

type MergedCard = {
  id: string
  localId: string
  nameEn: string
  nameEs: string | null
  imageEs: string | null
  imageEn: string | null
}

function mergeCardLists(english: TcgdexListItem[], spanish: TcgdexListItem[]): MergedCard[] {
  const byId = new Map<string, MergedCard>()
  for (const row of english) {
    byId.set(row.id, {
      id: row.id,
      localId: row.localId ?? '',
      nameEn: row.name?.trim() || row.id,
      nameEs: null,
      imageEs: null,
      imageEn: row.image ?? galleryAsset(row.id, 'en'),
    })
  }
  for (const row of spanish) {
    const current = byId.get(row.id)
    const nameEs = row.name?.trim() || null
    if (!current) {
      byId.set(row.id, {
        id: row.id,
        localId: row.localId ?? '',
        nameEn: '',
        nameEs,
        imageEs: row.image ?? galleryAsset(row.id, 'es'),
        imageEn: null,
      })
      continue
    }
    current.nameEs = nameEs
    current.imageEs = row.image ?? galleryAsset(row.id, 'es')
    if (!current.localId && row.localId) current.localId = row.localId
  }
  return [...byId.values()]
}

function searchRank(card: MergedCard, parsed: ParsedQuery): number {
  if (parsed.cardId && card.id.toLowerCase() === parsed.cardId) return 0
  const wanted = foldText(parsed.name)
  const exactName =
    wanted.length > 0 &&
    (foldText(card.nameEn) === wanted || (card.nameEs != null && foldText(card.nameEs) === wanted))
  const wantedLocal = parsed.localId ?? parsed.filters.find((token) => /^\d+$/.test(token)) ?? null
  const exactLocal = wantedLocal != null && sameLocalId(card.localId, wantedLocal)
  if (exactName && exactLocal) return 1
  if (exactLocal || (parsed.cardId != null && card.id.toLowerCase().startsWith(`${parsed.cardId}-`))) return 2
  return 3
}

export async function searchCards(
  query: string,
  setId?: string | null,
  language: CardLanguage = 'ES-LATAM',
): Promise<CardHit[]> {
  const parsed = parseCardQuery(query)
  const expansion = setId?.trim() || null
  if (!expansion && !parsed.cardId && parsed.name.length < 2) return []
  return dedupe(
    `search:${language}:${expansion ?? ''}:${parsed.cardId ?? ''}:${parsed.name}:${parsed.localId ?? ''}:${parsed.filters.join(',')}`,
    () => runSearch(parsed, expansion, language),
  )
}

async function runSearch(parsed: ParsedQuery, expansion: string | null, language: CardLanguage): Promise<CardHit[]> {

  const [englishResult, spanishResult] = await Promise.allSettled([
    searchLanguage('en', parsed, expansion),
    searchLanguage('es', parsed, expansion),
  ])
  if (englishResult.status === 'rejected' && spanishResult.status === 'rejected') {
    throw englishResult.reason instanceof Error
      ? englishResult.reason
      : new Error('No pude consultar TCGdex.')
  }
  const english = englishResult.status === 'fulfilled' ? englishResult.value : []
  const spanish = spanishResult.status === 'fulfilled' ? spanishResult.value : []
  const merged = mergeCardLists(english, spanish)

  let catalog: BilingualSet[] = []
  try {
    catalog = await getBilingualSets()
  } catch {
    catalog = []
  }
  const setsById = new Map(catalog.map((set) => [set.id, set]))
  const dates = await westernReleaseDates()

  return merged
    .filter((card) => (language === 'EN' ? Boolean(card.nameEn) : Boolean(card.nameEs || card.nameEn)))
    .map((card) => {
      const setKey = setIdOf(card.id, card.localId)
      const setInfo = setsById.get(setKey)
      const name = language === 'EN' ? card.nameEn : card.nameEs || card.nameEn
      const setName =
        language === 'EN'
          ? setInfo?.nameEn || setKey.toUpperCase()
          : setInfo?.nameEs || setInfo?.nameEn || setKey.toUpperCase()
      const images = resolveCardImageCandidates(
        language === 'EN'
          ? { imageEs: null, imageEn: card.imageEn }
          : { imageEs: card.imageEs, imageEn: card.imageEn },
        language,
      )
      return {
        id: card.id,
        name,
        nameEn: card.nameEn,
        nameEs: card.nameEs,
        localId: card.localId,
        numberLabel: printedNumber(card.localId, setInfo?.officialCount ?? setInfo?.cardCount ?? null, setKey),
        setId: setKey,
        setName,
        setNameEs: setInfo?.nameEs ?? null,
        setNameEn: setInfo?.nameEn ?? null,
        imageUrl: images[0] ?? null,
        imageFallbackUrl: images[1] ?? null,
        imageEs: card.imageEs,
        imageEn: card.imageEn,
      }
    })
    .filter((hit) => hitMatchesFilters(parsed.filters, hit))
    .sort((left, right) => compareSearchHits(left, right, dates, parsed))
}

const VARIANT_TTL_MS = 24 * 60 * 60 * 1000
type RememberedVariants = { savedAt: number; variants: CardVariantPrice[] }

const variantMemory = new Map<string, RememberedVariants>()

function readVariantMemory(cardId: string): CardVariantPrice[] | null {
  const cached = variantMemory.get(cardId)
  if (cached && Date.now() - cached.savedAt < VARIANT_TTL_MS) return cached.variants
  return null
}

function writeVariantMemory(cardId: string, variants: CardVariantPrice[]) {
  if (variants.length === 0) return
  const savedAt = Date.now()
  variantMemory.set(cardId, { savedAt, variants })
}

type PriceSource = 'tcgcsv' | 'tcgdex'

type TcgcsvVariant = {
  key: string
  label: string
  marketUsd: number | null
}

function cachePricingSource(value: unknown): PriceSource | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const source = (value as { source?: unknown }).source
  return source === 'tcgcsv' || source === 'tcgdex' ? source : null
}

function applyTcgcsv(rows: TcgcsvVariant[], fallback: CardVariantPrice[]): CardVariantPrice[] {
  return mergeMarketPrices(
    rows.map((row) => ({ id: row.key, tcgUsd: row.marketUsd })),
    fallback,
  )
}

async function quoteFromSetMarket(
  cardId: string,
  localId: string,
  nameEn: string,
  setId: string,
  setNameEn: string,
  fallback: CardVariantPrice[],
  japanese = isJapaneseCardId(cardId),
): Promise<CardVariantPrice[] | null> {
  try {
    const quotes = await loadSetQuotes(setId, setNameEn, japanese ? 'jp' : 'western')
    const match = quoteForCard(
      {
        localId,
        name: nameEn,
        nameEn,
        numberLabel: localId,
      },
      quotes,
    )
    if (match?.variants?.length) return mergeMarketPrices(match.variants, fallback)
    // Un precio sin acabado solo sirve cuando la carta tiene una única variante.
    if (match?.marketUsd == null || fallback.length > 1) return null
    return mergeMarketPrices([{ id: fallback[0]?.id ?? 'normal', tcgUsd: match.marketUsd }], fallback)
  } catch {
    return null
  }
}

async function fetchTcgcsvPrices(input: {
  setId: string
  setNameEn: string
  localId: string
  cardNameEn: string
  market?: 'jp'
  lang?: 'ja'
}): Promise<{ status: 'hit'; variants: TcgcsvVariant[] } | { status: 'miss' } | { status: 'error' }> {
  if (!input.setNameEn || !input.localId || !input.cardNameEn) return { status: 'miss' }
  try {
    const { data, error } = await invokeFunction<{ variants?: unknown }>('tcgcsv-prices', { ...input })
    if (error) return { status: 'error' }
    const rows = (data as { variants?: unknown } | null)?.variants
    if (!Array.isArray(rows)) return { status: 'error' }
    const variants: TcgcsvVariant[] = []
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const item = row as { key?: unknown; label?: unknown; marketUsd?: unknown }
      const key = typeof item.key === 'string' ? item.key.trim() : ''
      if (!key) continue
      const marketUsd = item.marketUsd == null ? null : positive(item.marketUsd)
      if (item.marketUsd != null && marketUsd == null) continue
      const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : key
      variants.push({ key, label, marketUsd })
    }
    if (variants.length === 0) return { status: 'miss' }
    return { status: 'hit', variants }
  } catch {
    return { status: 'error' }
  }
}

async function tcgcsvIdentity(
  cardId: string,
  row: CacheRow,
): Promise<{ setId: string; setNameEn: string; localId: string; cardNameEn: string; japanese: boolean } | null> {
  const localId = row.local_id?.trim() ?? ''
  const cardNameEn = row.name_en?.trim() ?? ''
  if (!localId || !cardNameEn) return null
  const setId = setIdOf(cardId, localId)
  const japanese = isJapaneseCardId(cardId)
  try {
    const setNameEn = japanese
      ? ((await listJapaneseSetSeries()).flatMap((serie) => serie.sets).find((set) => set.id === setId)?.nameEn?.trim() ?? setId)
      : ((await getBilingualSets()).find((set) => set.id === setId)?.nameEn?.trim() ?? '')
    if (!setNameEn) return null
    return { setId, setNameEn, localId, cardNameEn, japanese }
  } catch {
    return japanese ? { setId, setNameEn: setId, localId, cardNameEn, japanese } : null
  }
}

function variantsFromCache(row: CacheRow): CardVariantPrice[] {
  const tcgUsd = positive(row.tcg_usd)
  const cmEur = positive(row.cm_eur)
  if (tcgUsd == null && cmEur == null) return []
  return [{ id: 'normal', tcgUsd, cmEur }]
}

function isFresh(updatedAt: string): boolean {
  const time = Date.parse(updatedAt)
  if (!Number.isFinite(time)) return false
  return Date.now() - time < CACHE_TTL_MS
}

async function readCache(cardId: string): Promise<CacheRow | null> {
  try {
    const { data, error } = await supabase
      .from('card_prices_cache')
      .select(
        'card_id,name_en,name_es,set_name,local_id,rarity,image_url,tcg_usd,cm_eur,confidence,variants_pricing,updated_at',
      )
      .eq('card_id', cardId)
      .abortSignal(AbortSignal.timeout(9000))
      .maybeSingle()

    if (error || !data) return null
    return data as CacheRow
  } catch {
    return null
  }
}

async function cacheToDetail(
  row: CacheRow,
  variants: CardVariantPrice[],
  declared: string[],
  priceSource: PriceSource,
): Promise<CardDetail> {
  const localId = row.local_id ?? ''
  const setId = setIdOf(row.card_id, localId)
  const japanese = isJapaneseCardId(row.card_id)
  let setNameEs: string | null = row.set_name?.trim() || null
  let setNameEn: string | null = null
  let total: number | null = null
  if (japanese) {
    setNameEs = readableJapaneseSetName(setId, row.set_name)
    setNameEn = setNameEs
  } else {
    try {
      const found = (await getBilingualSets()).find((set) => set.id === setId)
      if (found) {
        setNameEs = found.nameEs
        setNameEn = found.nameEn
        total = found.officialCount ?? found.cardCount
      }
    } catch {
      total = null
    }
  }
  const stored = row.image_url
  const high = cardAssetUrl(stored ? availableArt(stored) : null, 'high') ?? sizedAsset(galleryAsset(row.card_id, 'es'), 'high')
  const images =
    high && high.includes('/assets.tcgdex.net/es/')
      ? { imageUrl: high, imageFallbackUrl: withAssetLang(high, 'en') }
      : { imageUrl: high, imageFallbackUrl: null }
  const displayName = japanese ? readableJapaneseCardName(row.name_en) : row.name_en
  const marketImage =
    japanese || needsMarketArt(setId, localId, images.imageUrl)
      ? await marketImageForCard(row.card_id, localId, displayName, setId, setNameEn || row.set_name || setId)
      : null
  const preferMarket = Boolean(marketImage) && needsMarketArt(setId, localId, images.imageUrl)
  return {
    id: row.card_id,
    nameEn: displayName,
    nameEs: japanese ? displayName : row.name_es,
    nameJa: japanese ? row.name_en : null,
    setName: setNameEs || setNameEn || setId.toUpperCase(),
    setNameEs,
    setNameEn,
    localId,
    numberLabel: printedNumber(localId, total, setId),
    rarity: row.rarity ?? '',
    imageUrl: preferMarket ? marketImage : images.imageUrl,
    imageFallbackUrl: preferMarket ? images.imageUrl ?? images.imageFallbackUrl : images.imageFallbackUrl ?? marketImage,
    tcgUsd: variants.length > 0 ? (preferredVariant(variants)?.tcgUsd ?? null) : positive(row.tcg_usd),
    cmEur: variants.length > 0 ? (preferredVariant(variants)?.cmEur ?? null) : positive(row.cm_eur),
    variants,
    declaredVariants: declared,
    priceSource,
  }
}

async function marketImageForCard(
  cardId: string,
  localId: string,
  nameEn: string,
  setId: string,
  setNameEn: string,
): Promise<string | null> {
  try {
    const maps = await loadSetCardImages(setId, setNameEn, isJapaneseCardId(cardId) ? 'jp' : 'western')
    return cardImageFromTcgcsv(
      {
        localId,
        name: nameEn,
        nameEn,
        numberLabel: localId,
      },
      maps,
    )
  } catch {
    return null
  }
}

async function loadJapaneseCardDetail(cardId: string): Promise<CardDetail> {
  const rawId = catalogCardId(cardId)
  if (isPocketCard({ id: rawId })) {
    throw new Error('Esta carta es de Pokémon TCG Pocket.')
  }

  const cached = await readCache(cardId)
  const stored = cached ? parseStoredVariants(cached.variants_pricing) : null
  if (cached && isFresh(cached.updated_at) && stored && cachePricingSource(cached.variants_pricing) === 'tcgcsv') {
    return cacheToDetail(cached, stored.variants, stored.declared, 'tcgcsv')
  }

  const source = await fetchJson<TcgdexCard>(`https://api.tcgdex.net/v2/ja/cards/${encodeURIComponent(rawId)}`)
  if (!source) {
    if (cached && stored) return cacheToDetail(cached, stored.variants, stored.declared, 'tcgdex')
    throw new Error('No encontré esa carta japonesa en TCGdex.')
  }
  if (isPocketCard({ id: rawId, localId: source.localId, image: source.image, rarity: source.rarity })) {
    throw new Error('Esta carta es de Pokémon TCG Pocket.')
  }

  const tcgdexVariants = extractVariantPrices(source, null)
  const declared = declaredVariantIds(source, null)
  const localId = source.localId || ''
  const expansionId = setIdOf(cardId, localId)
  const printedSet = source.set?.name?.trim() || expansionId
  const setName = readableJapaneseSetName(expansionId, printedSet)
  const printedName = source.name?.trim() || rawId
  const name = readableJapaneseCardName(printedName)
  let variants = tcgdexVariants
  let priceSource: PriceSource = 'tcgdex'
  const csv = await fetchTcgcsvPrices({
    setId: expansionId,
    setNameEn: setName,
    localId,
    cardNameEn: name,
    market: 'jp',
    lang: 'ja',
  })
  if (csv.status === 'hit') {
    variants = applyTcgcsv(csv.variants, tcgdexVariants)
    priceSource = 'tcgcsv'
  } else {
    const quoted = await quoteFromSetMarket(cardId, localId, name, expansionId, setName, tcgdexVariants, true)
    if (quoted) {
      variants = quoted
      priceSource = 'tcgcsv'
    }
  }
  writeVariantMemory(cardId, variants)
  const preferred = preferredVariant(variants)
  const total = positive(source.set?.cardCount?.official) ?? positive(source.set?.cardCount?.total)
  const imageBase = source.image?.replace(/\/+$/, '') ?? null
  const imageUrl = imageBase ? `${imageBase}/high.webp` : null
  const marketImage = await marketImageForCard(cardId, localId, name, expansionId, setName)
  const detail: CardDetail = {
    id: cardId,
    nameEn: name,
    nameEs: name,
    nameJa: printedName,
    setName,
    setNameEs: setName,
    setNameEn: setName,
    localId,
    numberLabel: printedNumber(localId, total, expansionId),
    rarity: source.rarity || '',
    imageUrl: imageUrl || marketImage,
    imageFallbackUrl: marketImage || (imageBase ? `${imageBase}/high.png` : null),
    tcgUsd: preferred?.tcgUsd ?? null,
    cmEur: preferred?.cmEur ?? null,
    variants,
    declaredVariants: declared,
    priceSource,
  }
  const cacheIsFresh = cached != null && isFresh(cached.updated_at)
  if (priceSource === 'tcgcsv' || !cacheIsFresh || !stored) {
    requestPriceRefresh([cardId])
  }
  return detail
}

async function fetchCardPair(cardId: string): Promise<[TcgdexCard | null, TcgdexCard | null]> {
  return Promise.all([
    fetchJson<TcgdexCard>(`https://api.tcgdex.net/v2/es/cards/${encodeURIComponent(cardId)}`),
    fetchJson<TcgdexCard>(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(cardId)}`),
  ])
}

/** Precio de Cardmarket y rareza que usa la ficha. La respuesta queda en memoria y la ficha la vuelve a usar. */
export async function getEuropeanPrices(cardId: string): Promise<{ variants: CardVariantPrice[]; rarity: string } | null> {
  const read = (lang: 'en' | 'es' | 'ja') =>
    fetchJson<TcgdexCard>(`https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(catalogCardId(cardId))}`)
  try {
    const card = isJapaneseCardId(cardId) ? await read('ja') : ((await read('en')) ?? (await read('es')))
    return card ? { variants: extractVariantPrices(card, null), rarity: card.rarity ?? '' } : null
  } catch {
    return null
  }
}

/** La ficha usa tal cual un precio guardado hace menos de un día; uno más viejo lo vuelve a consultar. */
export function isSheetPrice(updatedAt: unknown, pricing: unknown): boolean {
  return typeof updatedAt === 'string' && isFresh(updatedAt) && parseStoredVariants(pricing) != null && cachePricingSource(pricing) === 'tcgcsv'
}

export async function getCardVariantPrices(cardId: string): Promise<CardVariantPrice[]> {
  return dedupe(`card-variants:${cardId}`, () => loadCardVariantPrices(cardId))
}

async function loadCardVariantPrices(cardId: string): Promise<CardVariantPrice[]> {
  if (isJapaneseCardId(cardId)) {
    const detail = await getCardDetail(cardId)
    return detail.variants
  }
  const cached = await readCache(cardId)
  const stored = cached ? parseStoredVariants(cached.variants_pricing) : null
  if (cached && stored && isFresh(cached.updated_at)) {
    writeVariantMemory(cardId, stored.variants)
    return stored.variants
  }

  try {
    const [spanish, english] = await fetchCardPair(cardId)
    const variants = extractVariantPrices(english, spanish)
    writeVariantMemory(cardId, variants)
    if (cached && !stored) requestPriceRefresh([cardId])
    return variants
  } catch {
    return stored?.variants ?? readVariantMemory(cardId) ?? []
  }
}

const detailMemory = new Map<string, CardDetail>()

export async function getCardDetail(cardId: string): Promise<CardDetail> {
  const cached = detailMemory.get(cardId)
  if (cached) return cached
  return dedupe(`card-detail:${cardId}`, async () => {
    const hit = detailMemory.get(cardId)
    if (hit) return hit
    const detail = await loadCardDetail(cardId)
    detailMemory.set(cardId, detail)
    return detail
  })
}

async function loadCardDetail(cardId: string): Promise<CardDetail> {
  if (isJapaneseCardId(cardId)) return loadJapaneseCardDetail(cardId)
  if (isPocketCard({ id: cardId })) {
    throw new Error('Esta carta es de Pokémon TCG Pocket.')
  }

  const cached = await readCache(cardId)
  const cachedUsable =
    cached && !isPocketCard({ id: cached.card_id, rarity: cached.rarity, image: cached.image_url })
      ? cached
      : null
  const stored = cachedUsable ? parseStoredVariants(cachedUsable.variants_pricing) : null
  const remembered = readVariantMemory(cardId)
  const cachedSource = cachePricingSource(cachedUsable?.variants_pricing)

  if (cachedUsable && isFresh(cachedUsable.updated_at) && stored && cachedSource === 'tcgcsv') {
    return cacheToDetail(cachedUsable, stored.variants, stored.declared, 'tcgcsv')
  }

  if (cachedUsable && isFresh(cachedUsable.updated_at) && stored) {
    const identity = await tcgcsvIdentity(cardId, cachedUsable)
    if (identity) {
      const csv = await fetchTcgcsvPrices({
        ...identity,
        ...(identity.japanese ? { market: 'jp' as const, lang: 'ja' as const } : {}),
      })
      if (csv.status === 'hit') {
        const variants = applyTcgcsv(csv.variants, stored.variants)
        writeVariantMemory(cardId, variants)
        const detail = await cacheToDetail(cachedUsable, variants, stored.declared, 'tcgcsv')
        requestPriceRefresh([cardId])
        return detail
      }
      const quoted = await quoteFromSetMarket(
        cardId,
        identity.localId,
        identity.cardNameEn,
        identity.setId,
        identity.setNameEn,
        stored.variants,
        identity.japanese,
      )
      if (quoted) {
        writeVariantMemory(cardId, quoted)
        const detail = await cacheToDetail(cachedUsable, quoted, stored.declared, 'tcgcsv')
        requestPriceRefresh([cardId])
        return detail
      }
    }
    return cacheToDetail(cachedUsable, stored.variants, stored.declared, 'tcgdex')
  }

  const fallbackVariants = stored?.variants ?? remembered ?? (cachedUsable ? variantsFromCache(cachedUsable) : [])
  const fallbackDeclared = stored?.declared ?? []
  const fallbackSource = cachedSource ?? 'tcgdex'

  let spanish: TcgdexCard | null = null
  let english: TcgdexCard | null = null
  try {
    const pair = await fetchCardPair(cardId)
    spanish = pair[0]
    english = pair[1]
  } catch (error) {
    if (cachedUsable) return cacheToDetail(cachedUsable, fallbackVariants, fallbackDeclared, fallbackSource)
    throw error instanceof Error ? error : new Error('No pude consultar TCGdex.')
  }

  const source = spanish ?? english
  if (!source) {
    if (cachedUsable) return cacheToDetail(cachedUsable, fallbackVariants, fallbackDeclared, fallbackSource)
    throw new Error('No encontré esa carta en TCGdex.')
  }
  if (
    isPocketCard({
      id: cardId,
      localId: source.localId,
      image: source.image,
      rarity: spanish?.rarity || english?.rarity,
    })
  ) {
    throw new Error('Esta carta es de Pokémon TCG Pocket.')
  }

  const tcgdexVariants = extractVariantPrices(english, spanish)
  const declared = declaredVariantIds(english, spanish)
  const localId = spanish?.localId || english?.localId || ''
  const expansionId = setIdOf(cardId, localId)
  let setNameEs = spanish?.set?.name?.trim() || null
  let setNameEn = english?.set?.name?.trim() || null
  if (!setNameEs || !setNameEn) {
    try {
      const found = (await getBilingualSets()).find((set) => set.id === expansionId)
      setNameEs = setNameEs || found?.nameEs || null
      setNameEn = setNameEn || found?.nameEn || null
    } catch {
      // Los nombres que ya vinieron en la ficha alcanzan.
    }
  }
  const nameEs = spanish?.name?.trim() || null
  const nameEn = english?.name?.trim() || nameEs || cardId
  let variants = tcgdexVariants
  let priceSource: PriceSource = 'tcgdex'
  if (setNameEn && localId && nameEn) {
    const csv = await fetchTcgcsvPrices({
      setId: expansionId,
      setNameEn,
      localId,
      cardNameEn: nameEn,
    })
    if (csv.status === 'hit') {
      variants = applyTcgcsv(csv.variants, tcgdexVariants)
      priceSource = 'tcgcsv'
    } else {
      const quoted = await quoteFromSetMarket(cardId, localId, nameEn, expansionId, setNameEn, tcgdexVariants)
      if (quoted) {
        variants = quoted
        priceSource = 'tcgcsv'
      }
    }
  }
  writeVariantMemory(cardId, variants)
  const preferred = preferredVariant(variants)
  const setName = setNameEs || setNameEn || expansionId.toUpperCase()
  const printed = english?.set?.cardCount ?? spanish?.set?.cardCount
  const total = positive(printed?.official) ?? positive(printed?.total)
  const images = assetPair(spanish?.image ?? galleryAsset(cardId, 'es'), english?.image ?? galleryAsset(cardId, 'en'), 'high')
  const marketImage = needsMarketArt(expansionId, localId, images.imageUrl)
    ? await marketImageForCard(cardId, localId, nameEn, expansionId, setNameEn || setName)
    : null
  const preferMarket = Boolean(marketImage) && needsMarketArt(expansionId, localId, images.imageUrl)
  const detail: CardDetail = {
    id: cardId,
    nameEn,
    nameEs,
    setName,
    setNameEs,
    setNameEn,
    localId,
    numberLabel: printedNumber(localId, total, expansionId),
    rarity: english?.rarity || spanish?.rarity || '',
    imageUrl: preferMarket ? marketImage : images.imageUrl || marketImage,
    imageFallbackUrl: preferMarket ? images.imageUrl || images.imageFallbackUrl : images.imageFallbackUrl || marketImage,
    tcgUsd: preferred?.tcgUsd ?? null,
    cmEur: preferred?.cmEur ?? null,
    variants,
    declaredVariants: declared,
    priceSource,
  }

  const cacheIsFresh = cachedUsable != null && isFresh(cachedUsable.updated_at)
  if (priceSource === 'tcgcsv' || !cacheIsFresh || !stored) {
    requestPriceRefresh([cardId])
  }

  return detail
}

export type CardAttack = {
  name: string
  damage: string | null
  effect: string | null
}

export type CardPlay = {
  hp: number | null
  types: string[]
  stage: string | null
  category: string | null
  evolveFrom: string | null
  description: string | null
  attacks: CardAttack[]
  abilities: CardAttack[]
}

export function hasCardPlay(play: CardPlay | null): boolean {
  if (!play) return false
  return Boolean(
    play.hp ||
      play.types.length ||
      play.stage ||
      play.category ||
      play.evolveFrom ||
      play.description ||
      play.attacks.length ||
      play.abilities.length,
  )
}

export async function loadCardPlay(cardId: string, language: CardLanguage): Promise<CardPlay | null> {
  return dedupe(`card-play:${cardId}:${language}`, () => readCardPlay(cardId, language))
}

async function readCardPlay(cardId: string, language: CardLanguage): Promise<CardPlay | null> {
  if (isJapaneseCardId(cardId) || language === 'JP') {
    const japanese = await fetchJson<TcgdexPlayCard>(
      `https://api.tcgdex.net/v2/ja/cards/${encodeURIComponent(catalogCardId(cardId))}`,
    )
    if (!japanese) return null
    const play = readPlay(japanese, null)
    return hasCardPlay(play) ? play : null
  }
  const [spanish, english] = await Promise.all([
    fetchJson<TcgdexPlayCard>(`https://api.tcgdex.net/v2/es/cards/${encodeURIComponent(cardId)}`),
    fetchJson<TcgdexPlayCard>(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(cardId)}`),
  ])
  const primary = language === 'EN' ? english ?? spanish : spanish ?? english
  const secondary = primary === english ? spanish : english
  if (!primary && !secondary) return null
  const play = readPlay(primary, secondary)
  return hasCardPlay(play) ? play : null
}

type TcgdexPlayCard = {
  hp?: unknown
  types?: unknown
  stage?: unknown
  category?: unknown
  evolveFrom?: unknown
  description?: unknown
  effect?: unknown
  attacks?: unknown
  abilities?: unknown
}

function readPlay(primary: TcgdexPlayCard | null, secondary: TcgdexPlayCard | null): CardPlay {
  return {
    hp: positive(primary?.hp) ?? positive(secondary?.hp),
    types: textList(primary?.types).length ? textList(primary?.types) : textList(secondary?.types),
    stage: text(primary?.stage) ?? text(secondary?.stage),
    category: text(primary?.category) ?? text(secondary?.category),
    evolveFrom: text(primary?.evolveFrom) ?? text(secondary?.evolveFrom),
    description: text(primary?.description) ?? text(primary?.effect) ?? text(secondary?.description) ?? text(secondary?.effect),
    attacks: readMoves(primary?.attacks).length ? readMoves(primary?.attacks) : readMoves(secondary?.attacks),
    abilities: readMoves(primary?.abilities).length ? readMoves(primary?.abilities) : readMoves(secondary?.abilities),
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
}

function readMoves(value: unknown): CardAttack[] {
  if (!Array.isArray(value)) return []
  const moves: CardAttack[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as { name?: unknown; damage?: unknown; effect?: unknown }
    const name = text(row.name)
    if (!name) continue
    const damage = row.damage == null ? null : String(row.damage).trim() || null
    moves.push({ name, damage, effect: text(row.effect) })
  }
  return moves
}
