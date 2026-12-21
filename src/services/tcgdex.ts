import { calculateCardPrices, type CardLanguage, type PriceConfidence } from '../engine/priceEngine'
import {
  declaredVariantIds,
  extractVariantPrices,
  parseStoredVariants,
  preferredVariant,
  variantLabel,
  type CardVariantPrice,
  type VariantSource,
} from './cardVariants'
import { CATALOG_TTL_MS } from '../lib/appCache'
import { fetchWithTimeout, invokeFunction } from '../lib/fetchWithTimeout'
import { dedupe } from '../lib/inflight'
import { getFxRates } from './fx'
import { cardImageFromTcgcsv, loadSetCardImages, loadSetQuotes, quoteForCard } from './sets'
import { supabase } from '../lib/supabase'
import { cardAssetUrl, resolveCardImageCandidates } from '../lib/cardImages'

const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const SETS_TTL_MS = CATALOG_TTL_MS
const SETS_STORAGE_KEY = 'app-tcg.sets.v1'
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

export function parseCardQuery(query: string): ParsedQuery {
  const trimmed = query.trim().replace(/\s+/g, ' ')
  const idMatch = trimmed.match(/^([a-z0-9]+)-([a-z0-9]+)$/i)
  if (idMatch) {
    return { name: '', localId: idMatch[2] ?? null, cardId: trimmed.toLowerCase() }
  }
  const match = trimmed.match(/^(.*?)(?:\s+#?(\d+))(?:\s*\/\s*\d+)?$/)
  if (!match) return { name: trimmed, localId: null, cardId: null }
  const name = match[1]?.trim() ?? ''
  const localId = match[2] ?? null
  if (!name || !localId) return { name: trimmed, localId: null, cardId: null }
  return { name, localId, cardId: null }
}

export function formatCollectorNumber(localId: string, total: number | null): string {
  const printed = /^\d+$/.test(localId) ? String(Number(localId)) : localId
  if (total == null) return printed
  return `${printed}/${total}`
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

function foldText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function isPocketRarity(rarity: string | null | undefined): boolean {
  if (!rarity) return false
  const text = foldText(rarity)
  if (!text) return false
  if (/\b(?:one|two|three|four|un|uno|dos|tres|cuatro|1|2|3|4)\s+diamonds?\b/.test(text)) return true
  if (/\b(?:un|uno|dos|tres|cuatro)\s+diamantes?\b/.test(text)) return true
  if (/\bcrown\b/.test(text) || /\bcorona\b/.test(text)) return true
  return false
}

function isPocketCard(card: {
  id: string
  localId?: string | null
  image?: string | null
  rarity?: string | null
}): boolean {
  if (/^P-A(?:-|$)/i.test(card.id) || /^A[123](?:-|$)/i.test(card.id)) return true
  if (card.image && /\/tcgp\//i.test(card.image)) return true
  const setId = setIdOf(card.id, card.localId ?? '')
  if (/^(?:tcgp|a[123]|p-a)$/i.test(setId)) return true
  return isPocketRarity(card.rarity)
}

function setIdOf(cardId: string, localId: string): string {
  const suffix = `-${localId}`
  if (localId && cardId.endsWith(suffix)) return cardId.slice(0, -suffix.length)
  const dash = cardId.lastIndexOf('-')
  return dash > 0 ? cardId.slice(0, dash) : cardId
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
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(SETS_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { savedAt?: number; sets?: BilingualSet[] }
    if (!Array.isArray(parsed.sets) || parsed.sets.length === 0 || !Number.isFinite(parsed.savedAt)) return null
    return { savedAt: parsed.savedAt ?? 0, sets: parsed.sets }
  } catch {
    return null
  }
}

function writeStoredSets(value: { savedAt: number; sets: BilingualSet[] }) {
  if (typeof localStorage === 'undefined' || value.sets.length === 0) return
  try {
    localStorage.setItem(SETS_STORAGE_KEY, JSON.stringify(value))
  } catch {
    // El catálogo sigue en memoria si el navegador bloquea el almacenamiento.
  }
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

async function searchLanguage(lang: 'es' | 'en', parsed: ParsedQuery, setId: string | null) {
  const url = new URL(`https://api.tcgdex.net/v2/${lang}/cards`)
  if (parsed.cardId) url.searchParams.set('id', parsed.cardId)
  else if (parsed.name) url.searchParams.set('name', parsed.name)
  if (parsed.localId && !parsed.cardId) url.searchParams.set('localId', parsed.localId)
  if (setId) url.searchParams.set('set', setId)
  const rows = (await fetchJson<TcgdexListItem[]>(url.toString())) ?? []
  return rows.filter((row) => !isPocketCard(row))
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
      imageEn: row.image ?? null,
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
        imageEs: row.image ?? null,
        imageEn: null,
      })
      continue
    }
    current.nameEs = nameEs
    current.imageEs = row.image ?? null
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
  const exactLocal = parsed.localId != null && sameLocalId(card.localId, parsed.localId)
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
    `search:${language}:${expansion ?? ''}:${parsed.cardId ?? ''}:${parsed.name}:${parsed.localId ?? ''}`,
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
        numberLabel: formatCollectorNumber(card.localId, setInfo?.cardCount ?? null),
        setId: setKey,
        setName,
        setNameEs: setInfo?.nameEs ?? null,
        setNameEn: setInfo?.nameEn ?? null,
        imageUrl: images[0] ?? null,
        imageFallbackUrl: images[1] ?? null,
        imageEs: card.imageEs,
        imageEn: card.imageEn,
        rank: searchRank(card, parsed),
        hasImage: images.length > 0,
      }
    })
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank
      if (a.rank === 1) {
        const baseBoost = Number(a.setId !== 'base1') - Number(b.setId !== 'base1')
        if (baseBoost !== 0) return baseBoost
      }
      if (a.rank <= 1 && a.setId !== b.setId) return a.setId.localeCompare(b.setId)
      if (a.hasImage !== b.hasImage) return Number(b.hasImage) - Number(a.hasImage)
      return a.name.localeCompare(b.name, language === 'EN' ? 'en' : 'es')
    })
    .map(({ rank: _rank, hasImage: _hasImage, ...hit }) => hit)
}

const VARIANT_TTL_MS = 24 * 60 * 60 * 1000
const VARIANTS_STORAGE_KEY = 'app-tcg.variants.v1'

type RememberedVariants = { savedAt: number; variants: CardVariantPrice[] }

const variantMemory = new Map<string, RememberedVariants>()

function variantList(value: unknown): CardVariantPrice[] | null {
  if (!Array.isArray(value)) return null
  const variants: CardVariantPrice[] = []
  for (const row of value) {
    if (!row || typeof row !== 'object') return null
    const item = row as { id?: unknown; tcgUsd?: unknown; cmEur?: unknown }
    if (typeof item.id !== 'string' || !item.id.trim()) return null
    const tcgUsd = item.tcgUsd == null ? null : positive(item.tcgUsd)
    const cmEur = item.cmEur == null ? null : positive(item.cmEur)
    if (item.tcgUsd != null && tcgUsd == null) return null
    if (item.cmEur != null && cmEur == null) return null
    variants.push({ id: item.id, tcgUsd, cmEur })
  }
  return variants
}

function readVariantMemory(cardId: string): CardVariantPrice[] | null {
  const cached = variantMemory.get(cardId)
  if (cached && Date.now() - cached.savedAt < VARIANT_TTL_MS) return cached.variants
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(VARIANTS_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Record<string, RememberedVariants>
    const row = parsed[cardId]
    if (!row || Date.now() - row.savedAt >= VARIANT_TTL_MS) return null
    const variants = variantList(row.variants)
    if (!variants) return null
    variantMemory.set(cardId, { savedAt: row.savedAt, variants })
    return variants
  } catch {
    return null
  }
}

function writeVariantMemory(cardId: string, variants: CardVariantPrice[]) {
  if (variants.length === 0) return
  const savedAt = Date.now()
  variantMemory.set(cardId, { savedAt, variants })
  if (typeof localStorage === 'undefined') return
  try {
    const raw = localStorage.getItem(VARIANTS_STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, RememberedVariants>) : {}
    parsed[cardId] = { savedAt, variants }
    const fresh = Object.entries(parsed)
      .filter(([, row]) => row && Date.now() - row.savedAt < VARIANT_TTL_MS && variantList(row.variants))
      .sort((a, b) => b[1].savedAt - a[1].savedAt)
      .slice(0, 250)
    localStorage.setItem(VARIANTS_STORAGE_KEY, JSON.stringify(Object.fromEntries(fresh)))
  } catch {
    // La sesión conserva las variantes si el navegador bloquea el almacenamiento.
  }
}

type PriceSource = 'tcgcsv' | 'tcgdex'

type TcgcsvVariant = {
  key: string
  label: string
  marketUsd: number | null
}

const VARIANT_RANK = [
  'normal',
  'holofoil',
  'reverse-holofoil',
  'unlimited',
  'unlimitedHolofoil',
  'shadowlessHolofoil',
  'shadowless',
  '1stEdition',
  '1stEditionHolofoil',
  'wPromo',
]

function variantRank(id: string): number {
  const index = VARIANT_RANK.indexOf(id)
  return index === -1 ? VARIANT_RANK.length : index
}

function sortVariants(variants: CardVariantPrice[]): CardVariantPrice[] {
  return [...variants].sort((a, b) => variantRank(a.id) - variantRank(b.id) || a.id.localeCompare(b.id))
}

function cachePricingSource(value: unknown): PriceSource | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const source = (value as { source?: unknown }).source
  return source === 'tcgcsv' || source === 'tcgdex' ? source : null
}

function cmEurForVariant(id: string, fallback: CardVariantPrice[]): number | null {
  const direct = fallback.find((variant) => variant.id === id)?.cmEur
  if (direct != null) return direct
  const holo =
    id === 'holofoil' ||
    id === 'unlimitedHolofoil' ||
    id === 'shadowlessHolofoil' ||
    id === '1stEditionHolofoil' ||
    id === 'reverse-holofoil'
  if (holo) {
    return (
      fallback.find((variant) => variant.id === 'holofoil' && variant.cmEur != null)?.cmEur ??
      fallback.find((variant) => variant.id === '1stEditionHolofoil' && variant.cmEur != null)?.cmEur ??
      fallback.find((variant) => variant.cmEur != null && variant.id !== 'normal')?.cmEur ??
      null
    )
  }
  return fallback.find((variant) => variant.id === 'normal')?.cmEur ?? null
}

function applyTcgcsv(rows: TcgcsvVariant[], fallback: CardVariantPrice[]): CardVariantPrice[] {
  return sortVariants(
    rows.map((row) => ({
      id: row.key,
      tcgUsd: row.marketUsd,
      cmEur: cmEurForVariant(row.key, fallback),
    })),
  )
}

async function quoteFromSetMarket(
  cardId: string,
  localId: string,
  nameEn: string,
  setId: string,
  setNameEn: string,
  fallback: CardVariantPrice[],
): Promise<CardVariantPrice[] | null> {
  try {
    const quotes = await loadSetQuotes(setId, setNameEn)
    const match = quoteForCard(
      {
        id: cardId,
        localId,
        name: nameEn,
        nameEn,
        numberLabel: localId,
        imageEs: null,
        imageEn: null,
        imageMarket: null,
        imageFromApi: false,
      },
      quotes,
    )
    if (match?.marketUsd == null) return null
    const preferred = preferredVariant(fallback)
    return applyTcgcsv([{ key: preferred?.id ?? 'holo', label: preferred?.id ?? 'holo', marketUsd: match.marketUsd }], fallback)
  } catch {
    return null
  }
}

async function fetchTcgcsvPrices(input: {
  setId: string
  setNameEn: string
  localId: string
  cardNameEn: string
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
): Promise<{ setId: string; setNameEn: string; localId: string; cardNameEn: string } | null> {
  const localId = row.local_id?.trim() ?? ''
  const cardNameEn = row.name_en?.trim() ?? ''
  if (!localId || !cardNameEn) return null
  const setId = setIdOf(cardId, localId)
  try {
    const setNameEn = (await getBilingualSets()).find((set) => set.id === setId)?.nameEn?.trim() ?? ''
    if (!setNameEn) return null
    return { setId, setNameEn, localId, cardNameEn }
  } catch {
    return null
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
  let setNameEs: string | null = row.set_name?.trim() || null
  let setNameEn: string | null = null
  let total: number | null = null
  try {
    const found = (await getBilingualSets()).find((set) => set.id === setId)
    if (found) {
      setNameEs = found.nameEs
      setNameEn = found.nameEn
      total = found.cardCount
    }
  } catch {
    total = null
  }
  const stored = row.image_url
  const high = cardAssetUrl(stored, 'high')
  const images =
    high && high.includes('/assets.tcgdex.net/es/')
      ? { imageUrl: high, imageFallbackUrl: withAssetLang(high, 'en') }
      : { imageUrl: high, imageFallbackUrl: null }
  const marketImage =
    setId === '30th-c' || !images.imageUrl
      ? await marketImageForCard(row.card_id, localId, row.name_en, setId, setNameEn || row.set_name || setId)
      : null
  const preferMarket = Boolean(marketImage) && (setId === '30th-c' || !images.imageUrl)
  return {
    id: row.card_id,
    nameEn: row.name_en,
    nameEs: row.name_es,
    setName: setNameEs || setNameEn || setId.toUpperCase(),
    setNameEs,
    setNameEn,
    localId,
    numberLabel: formatCollectorNumber(localId, total),
    rarity: row.rarity ?? '',
    imageUrl: preferMarket ? marketImage : images.imageUrl,
    imageFallbackUrl: preferMarket ? images.imageUrl ?? images.imageFallbackUrl : images.imageFallbackUrl ?? marketImage,
    tcgUsd: preferredVariant(variants)?.tcgUsd ?? positive(row.tcg_usd),
    cmEur: preferredVariant(variants)?.cmEur ?? positive(row.cm_eur),
    variants,
    declaredVariants: declared,
    priceSource,
  }
}

function variantPricingPayload(
  variants: CardVariantPrice[],
  declared: string[],
  rarity: string,
  fx: { usdToMxn: number; eurToMxn: number },
  source: PriceSource,
) {
  const priced: Record<string, {
    label: string
    tcgUsd: number | null
    cmEur: number | null
    baseEnMxn: number | null
    latamMxn: number | null
    intercambio: number | null
    efectivo: number | null
    tienda: number | null
  }> = {}
  for (const variant of variants) {
    const quote = calculateCardPrices({
      tcgUsd: variant.tcgUsd,
      marketUsd: source === 'tcgcsv' ? variant.tcgUsd : null,
      cmEur: variant.cmEur,
      usdToMxn: fx.usdToMxn,
      eurToMxn: fx.eurToMxn,
      rarity,
      condition: 'NM',
      language: 'ES-LATAM',
    })
    priced[variant.id] = {
      label: variantLabel(variant.id),
      tcgUsd: variant.tcgUsd,
      cmEur: variant.cmEur,
      baseEnMxn: quote.baseEnMxn,
      latamMxn: quote.latamMxn,
      intercambio: quote.intercambio,
      efectivo: quote.efectivo,
      tienda: quote.tienda,
    }
  }
  return { source, declared, variants: priced }
}

function persistedImageUrl(detail: CardDetail): string | null {
  const url = detail.imageUrl ?? detail.imageFallbackUrl
  if (!url) return null
  if (setIdOf(detail.id, detail.localId) === '30th-c' && /assets\.tcgdex\.net/i.test(url) && detail.imageFallbackUrl && !/assets\.tcgdex\.net/i.test(detail.imageFallbackUrl)) {
    return detail.imageFallbackUrl
  }
  if (setIdOf(detail.id, detail.localId) === '30th-c' && /assets\.tcgdex\.net/i.test(url)) return null
  return url
}

async function marketImageForCard(
  cardId: string,
  localId: string,
  nameEn: string,
  setId: string,
  setNameEn: string,
): Promise<string | null> {
  try {
    const maps = await loadSetCardImages(setId, setNameEn)
    return cardImageFromTcgcsv(
      {
        id: cardId,
        localId,
        name: nameEn,
        nameEn,
        numberLabel: localId,
        imageEs: null,
        imageEn: null,
        imageMarket: null,
        imageFromApi: false,
      },
      maps,
    )
  } catch {
    return null
  }
}

async function persistCache(
  detail: CardDetail,
  confidence: PriceConfidence | null,
  baseEnMxn: number | null,
  latamMxn: number | null,
  variantsPricing: unknown,
) {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return

  if (detail.tcgUsd == null && detail.cmEur == null && detail.variants.length === 0) return

  const imageUrl = persistedImageUrl(detail)
  const { error } = await supabase.from('card_prices_cache').upsert(
    {
      card_id: detail.id,
      name_en: detail.nameEn,
      name_es: detail.nameEs,
      set_name: detail.setName,
      local_id: detail.localId,
      rarity: detail.rarity || null,
      ...(imageUrl ? { image_url: imageUrl } : {}),
      tcg_usd: detail.tcgUsd,
      cm_eur: detail.cmEur,
      base_en_mxn: baseEnMxn,
      latam_mxn: latamMxn,
      confidence,
      variants_pricing: variantsPricing,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'card_id' },
  )

  if (error && error.code !== '42501') {
    throw new Error(error.message)
  }
}

async function fetchCardPair(cardId: string): Promise<[TcgdexCard | null, TcgdexCard | null]> {
  return Promise.all([
    fetchJson<TcgdexCard>(`https://api.tcgdex.net/v2/es/cards/${encodeURIComponent(cardId)}`),
    fetchJson<TcgdexCard>(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(cardId)}`),
  ])
}

async function writeVariantPricing(
  cardId: string,
  variants: CardVariantPrice[],
  declared: string[],
  rarity: string,
) {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return
  if (variants.length === 0) return
  const fx = await getFxRates()
  const { error } = await supabase
    .from('card_prices_cache')
    .update({ variants_pricing: variantPricingPayload(variants, declared, rarity, fx, 'tcgdex') })
    .eq('card_id', cardId)
  if (error && error.code !== '42501') throw new Error(error.message)
}

export async function getCardVariantPrices(cardId: string): Promise<CardVariantPrice[]> {
  return dedupe(`card-variants:${cardId}`, () => loadCardVariantPrices(cardId))
}

async function loadCardVariantPrices(cardId: string): Promise<CardVariantPrice[]> {
  const cached = await readCache(cardId)
  const stored = cached ? parseStoredVariants(cached.variants_pricing) : null
  if (cached && stored && isFresh(cached.updated_at)) {
    writeVariantMemory(cardId, stored.variants)
    return stored.variants
  }

  try {
    const [spanish, english] = await fetchCardPair(cardId)
    const variants = extractVariantPrices(english, spanish)
    const declared = declaredVariantIds(english, spanish)
    writeVariantMemory(cardId, variants)
    if (cached && !stored) {
      try {
        await writeVariantPricing(cardId, variants, declared, cached.rarity ?? '')
      } catch {
        // La carpeta sigue con el precio en vivo si el caché viejo no se pudo actualizar.
      }
    }
    return variants
  } catch {
    return stored?.variants ?? readVariantMemory(cardId) ?? []
  }
}

async function saveDetailPrices(detail: CardDetail) {
  try {
    const fx = await getFxRates()
    const quote = calculateCardPrices({
      tcgUsd: detail.tcgUsd,
      marketUsd: detail.priceSource === 'tcgcsv' ? detail.tcgUsd : null,
      cmEur: detail.cmEur,
      usdToMxn: fx.usdToMxn,
      eurToMxn: fx.eurToMxn,
      rarity: detail.rarity,
      condition: 'NM',
      language: 'ES-LATAM',
    })
    await persistCache(
      detail,
      quote.confidence,
      quote.baseEnMxn,
      quote.latamMxn,
      variantPricingPayload(
        detail.variants,
        detail.declaredVariants,
        detail.rarity,
        fx,
        detail.priceSource,
      ),
    )
  } catch {
    // La ficha sigue con el cálculo en vivo si el caché no se pudo escribir.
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
      const csv = await fetchTcgcsvPrices(identity)
      if (csv.status === 'hit') {
        const variants = applyTcgcsv(csv.variants, stored.variants)
        writeVariantMemory(cardId, variants)
        const detail = await cacheToDetail(cachedUsable, variants, stored.declared, 'tcgcsv')
        await saveDetailPrices(detail)
        return detail
      }
      const quoted = await quoteFromSetMarket(cardId, identity.localId, identity.cardNameEn, identity.setId, identity.setNameEn, stored.variants)
      if (quoted) {
        writeVariantMemory(cardId, quoted)
        const detail = await cacheToDetail(cachedUsable, quoted, stored.declared, 'tcgcsv')
        await saveDetailPrices(detail)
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
  const total = positive(spanish?.set?.cardCount?.total) ?? positive(english?.set?.cardCount?.total)
  const images = assetPair(spanish?.image, english?.image, 'high')
  const marketImage =
    !images.imageUrl || expansionId === '30th-c'
      ? await marketImageForCard(cardId, localId, nameEn, expansionId, setNameEn || setName)
      : null
  const detail: CardDetail = {
    id: cardId,
    nameEn,
    nameEs,
    setName,
    setNameEs,
    setNameEn,
    localId,
    numberLabel: formatCollectorNumber(localId, total),
    rarity: english?.rarity || spanish?.rarity || '',
    imageUrl: expansionId === '30th-c' ? marketImage || images.imageUrl : images.imageUrl || marketImage,
    imageFallbackUrl:
      expansionId === '30th-c' ? images.imageUrl || images.imageFallbackUrl : images.imageFallbackUrl || marketImage,
    tcgUsd: preferred?.tcgUsd ?? null,
    cmEur: preferred?.cmEur ?? null,
    variants,
    declaredVariants: declared,
    priceSource,
  }

  const cacheIsFresh = cachedUsable != null && isFresh(cachedUsable.updated_at)
  if (priceSource === 'tcgcsv' || !cacheIsFresh || !stored) {
    await saveDetailPrices(detail)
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
