import { japaneseLocalLogo, localLogoUrl } from '../data/localLogoFiles'
import { upgradeTcgplayerImage } from '../lib/cardImages'
import { SET_LOGO_OVERRIDES, SET_NAMES_LATAM, resolveSetNames } from '../data/setNamesLatam'
import { calculateCardPrices, type CardLanguage } from '../engine/priceEngine'
import { preferredVariant, sortVariants, variantOfPrice, type CardVariantPrice } from './cardVariants'
import { CATALOG_TTL_MS } from '../lib/appCache'
import { toJapaneseCardId } from '../lib/cardLanguage'
import { readableJapaneseCardName } from '../data/pokemonNamesJa'
import { readableJapaneseSerieName, readableJapaneseSetName } from '../data/japaneseSetNames'
import { fetchWithTimeout, invokeFunction } from '../lib/fetchWithTimeout'
import { dedupe } from '../lib/inflight'
import { supabase } from '../lib/supabase'
import { getFxRates } from './fx'

const TTL_MS = CATALOG_TTL_MS
const QUOTE_KEY = 'app_tcg_set_quotes_v3'
const COVER_KEY = 'app_tcg_tcgcsv_covers_v1'
const CARD_MEDIA_KEY = 'app_tcg_tcgcsv_cards_v2'
const API = 'https://api.tcgdex.net/v2'

export type CatalogSet = {
  id: string
  serieId: string
  serieNameEn: string
  serieNameLatam: string
  nameLatam: string
  nameEn: string
  nameSpain: string
  searchTerms: string[]
  logoUrls: string[]
  logoPtcg: string | null
  symbolUrl: string | null
  releaseDate: string | null
  cardCountOfficial: number | null
  cardCountTotal: number | null
}

export type SetSerie = {
  id: string
  nameLatam: string
  nameEn: string
  sets: CatalogSet[]
}

export type SetCard = {
  id: string
  localId: string
  name: string
  nameEn: string
  numberLabel: string
  imageEs: string | null
  imageEn: string | null
  imageMarket: string | null
  imageFromApi: boolean
}

type RawBrief = {
  id?: string
  name?: string
  logo?: string
  symbol?: string
  releaseDate?: string
  cardCount?: { total?: number; official?: number }
}

type SeriesDetail = {
  id?: string
  name?: string
  sets?: RawBrief[]
}

type SetDetail = {
  name?: string
  releaseDate?: string
  serie?: { id?: string }
  cardCount?: { total?: number; official?: number }
  cards?: { id?: string; localId?: string; name?: string; image?: string }[]
}

type SerieHome = {
  serieId: string
  nameEn: string
  nameEs: string
  order: number
  brief: RawBrief | null
}

type StoredCatalog = { savedAt: number; series: SetSerie[] }

const SERIE_LATAM: Record<string, string> = {
  me: 'Megaevolución',
  sv: 'Escarlata y Púrpura',
  swsh: 'Espada y Escudo',
  sm: 'Sol y Luna',
  xy: 'XY',
  bw: 'Negro y Blanco',
  dp: 'Diamante y Perla',
  pl: 'Platino',
  hgss: 'HeartGold y SoulSilver',
  col: 'Llamada de las Leyendas',
  base: 'Base',
  gym: 'Gym',
  neo: 'Neo',
  lc: 'Legendary Collection',
  ecard: 'E-Card',
  ex: 'EX',
  pop: 'POP',
  mc: "McDonald's",
  tk: 'Kits de entrenador',
  misc: 'Otras / Promos',
}

const SERIE_RANK: Record<string, number> = {
  me: 0,
  sv: 1,
  swsh: 2,
  sm: 3,
  xy: 4,
  bw: 5,
  col: 6,
  hgss: 7,
  pl: 8,
  dp: 9,
  pop: 10,
  ex: 11,
  ecard: 12,
  lc: 13,
  neo: 14,
  gym: 15,
  base: 16,
  mc: 17,
  tk: 18,
  misc: 30,
}

export const ERA_FILTERS: { id: string; label: string; series: string[] }[] = [
  { id: 'todas', label: 'Todas', series: [] },
  { id: 'me', label: 'Megaevolución', series: ['me'] },
  { id: 'sv', label: 'Escarlata y Púrpura', series: ['sv'] },
  { id: 'swsh', label: 'Espada y Escudo', series: ['swsh'] },
  { id: 'sm', label: 'Sol y Luna', series: ['sm'] },
  { id: 'xy', label: 'XY', series: ['xy'] },
  { id: 'bw', label: 'Negro y Blanco', series: ['bw'] },
  { id: 'dp', label: 'Diamante y Perla', series: ['hgss', 'col', 'pl', 'dp'] },
  { id: 'classic', label: 'Base / Clásicas', series: ['ex', 'pop', 'ecard', 'lc', 'neo', 'gym', 'base'] },
  { id: 'otras', label: 'Otras / Promos', series: ['mc', 'tk', 'misc'] },
]

let memory: StoredCatalog | null = null
let pendingCatalogDates: Promise<void> = Promise.resolve()
const cardMemory = new Map<string, { cards: SetCard[]; releaseDate: string | null }>()
const catalogListeners = new Set<(series: SetSerie[]) => void>()

export function subscribeSetCatalog(listener: (series: SetSerie[]) => void) {
  catalogListeners.add(listener)
  return () => {
    catalogListeners.delete(listener)
  }
}

function notifyCatalog(series: SetSerie[]) {
  for (const listener of catalogListeners) listener(series)
}

function catalogIsComplete(series: SetSerie[]): boolean {
  return series.some((serie) => serie.sets.some((set) => set.logoPtcg || set.releaseDate))
}

async function refreshCatalog(): Promise<SetSerie[]> {
  return dedupe('catalog', async () => {
    const series = await loadCatalog()
    if (series.length === 0) throw new Error('No pude consultar las expansiones.')
    memory = { savedAt: Date.now(), series }
    if (catalogIsComplete(series)) writeStored(memory)
    notifyCatalog(series)
    return series
  })
}

export async function listSetSeries(): Promise<SetSerie[]> {
  if (memory?.series.length) {
    if (Date.now() - memory.savedAt >= TTL_MS) void refreshCatalog().catch(() => undefined)
    return memory.series
  }
  const stored = readStored()
  if (stored?.series.length) {
    memory = stored
    if (Date.now() - stored.savedAt >= TTL_MS) void refreshCatalog().catch(() => undefined)
    return stored.series
  }
  return refreshCatalog()
}

/** Catálogo con las fechas de lanzamiento ya puestas, para ordenar por ellas. */
export async function listDatedSetSeries(): Promise<SetSerie[]> {
  await listSetSeries()
  await pendingCatalogDates
  return listSetSeries()
}

let spanishSetMemory: { savedAt: number; ids: string[] } | null = null
const spanishCardMemory = new Map<string, boolean>()

function readSpanishSetIds(): string[] | null {
  return spanishSetMemory?.ids.length ? spanishSetMemory.ids : null
}

async function refreshSpanishSetIds(): Promise<string[]> {
  return dedupe('sets-es', async () => {
    const rows = await fetchOptional<RawBrief[]>(`${API}/es/sets`)
    const ids = (rows ?? []).map((row) => row.id?.trim() ?? '').filter(Boolean)
    if (ids.length === 0) throw new Error('No pude consultar las expansiones en español.')
    spanishSetMemory = { savedAt: Date.now(), ids }
    return ids
  })
}

export async function listSpanishSetIds(): Promise<Set<string>> {
  if (spanishSetMemory?.ids.length) {
    if (Date.now() - spanishSetMemory.savedAt >= TTL_MS) void refreshSpanishSetIds().catch(() => undefined)
    return new Set(spanishSetMemory.ids)
  }
  const stored = readSpanishSetIds()
  if (stored?.length) {
    if (Date.now() - (spanishSetMemory?.savedAt ?? 0) >= TTL_MS) void refreshSpanishSetIds().catch(() => undefined)
    return new Set(stored)
  }
  return new Set(await refreshSpanishSetIds())
}

export async function hasSpanishSet(setId: string): Promise<boolean> {
  const id = setId.trim()
  if (!id) return false
  try {
    const ids = await listSpanishSetIds()
    if (ids.has(id)) return true
    const lower = id.toLowerCase()
    for (const item of ids) {
      if (item.toLowerCase() === lower) return true
    }
    return false
  } catch {
    return true
  }
}

export async function hasSpanishCard(cardId: string): Promise<boolean> {
  const id = cardId.trim()
  if (!id || id.startsWith('ja:')) return false
  const remembered = spanishCardMemory.get(id)
  if (remembered != null) return remembered
  const setId = setIdFromCard(id)
  if (!(await hasSpanishSet(setId))) {
    spanishCardMemory.set(id, false)
    return false
  }
  try {
    const card = await fetchJson<{ id?: string }>(`${API}/es/cards/${encodeURIComponent(id)}`)
    const ok = Boolean(card?.id)
    spanishCardMemory.set(id, ok)
    return ok
  } catch {
    return true
  }
}

const JP_SERIE_RANK: Record<string, number> = {
  M: 0,
  SV: 1,
  S: 2,
  SM: 3,
  XY: 4,
  XYb: 5,
  BW: 6,
  L: 7,
  PCG: 8,
  ADV: 9,
  e: 10,
  web: 11,
  VS: 12,
  neo: 13,
  PMCG: 14,
}

let jpMemory: StoredCatalog | null = null
const jpCardMemory = new Map<string, { cards: SetCard[]; releaseDate: string | null }>()

function isChineseSetId(id: string): boolean {
  return /^CS/i.test(id)
}

function isJapanesePocket(id: string, logo?: string | null, symbol?: string | null): boolean {
  return isPocket(id, logo, symbol) || /\/tcgp\//i.test(`${logo ?? ''} ${symbol ?? ''}`)
}

async function refreshJapaneseCatalog(): Promise<SetSerie[]> {
  return dedupe('catalog-jp', async () => {
    const series = await loadJapaneseCatalog()
    if (series.length === 0) throw new Error('No pude consultar las expansiones japonesas.')
    jpMemory = { savedAt: Date.now(), series }
    writeJapaneseStored(jpMemory)
    return series
  })
}

export async function listJapaneseSetSeries(): Promise<SetSerie[]> {
  if (jpMemory?.series.length) {
    if (Date.now() - jpMemory.savedAt >= TTL_MS) void refreshJapaneseCatalog().catch(() => undefined)
    return jpMemory.series
  }
  const stored = readJapaneseStored()
  if (stored?.series.length) {
    jpMemory = stored
    if (Date.now() - stored.savedAt >= TTL_MS) void refreshJapaneseCatalog().catch(() => undefined)
    return stored.series
  }
  return refreshJapaneseCatalog()
}

export async function getJapaneseSetCards(setId: string): Promise<{ cards: SetCard[]; releaseDate: string | null }> {
  const cached = jpCardMemory.get(setId)
  if (cached) return cached
  return dedupe(`set-cards-jp:${setId}`, async () => {
    const hit = jpCardMemory.get(setId)
    if (hit) return hit
    const detail = await fetchJson<SetDetail>(`${API}/ja/sets/${encodeURIComponent(setId)}`)
    if (!detail) throw new Error('No pude abrir las cartas de la expansión japonesa.')
    const total = positive(detail.cardCount?.total) ?? positive(detail.cardCount?.official)
    const cards: SetCard[] = []
    for (const row of detail.cards ?? []) {
      const rawId = row.id?.trim()
      if (!rawId) continue
      const localId = clean(row.localId) || (rawId.includes('-') ? rawId.slice(rawId.lastIndexOf('-') + 1) : rawId)
      const printed = clean(row.name) || rawId
      const name = readableJapaneseCardName(printed)
      const image = asset(row.image)
      cards.push({
        id: toJapaneseCardId(rawId),
        localId,
        name,
        nameEn: name,
        numberLabel: total ? `${stripNumber(localId)}/${total}` : stripNumber(localId),
        imageEs: image,
        imageEn: image,
        imageMarket: null,
        imageFromApi: Boolean(image),
      })
    }
    cards.sort((a, b) => compareLocalId(a.localId, b.localId))
    await fillMissingCardImages(setId, readableJapaneseSetName(setId, clean(detail.name) || setId), cards, 'jp')
    const checklist = { cards, releaseDate: clean(detail.releaseDate) || null }
    if (cards.length > 0) jpCardMemory.set(setId, checklist)
    return checklist
  })
}

async function loadJapaneseCatalog(): Promise<SetSerie[]> {
  const [sets, series] = await Promise.all([
    fetchJson<RawBrief[]>(`${API}/ja/sets`),
    fetchJson<RawBrief[]>(`${API}/ja/series`),
  ])
  if (!sets) throw new Error('No pude consultar las expansiones japonesas.')

  const membership = new Map<string, { serieId: string; serieName: string; order: number; brief: RawBrief | null }>()
  await Promise.all(
    (series ?? [])
      .map((serie) => serie.id?.trim() ?? '')
      .filter((id) => id && id !== 'tcgp')
      .map(async (id) => {
        try {
          const detail = await fetchJson<SeriesDetail>(`${API}/ja/series/${encodeURIComponent(id)}`)
          const serieName = readableJapaneseSerieName(id, clean(detail?.name) || id)
          ;(detail?.sets ?? []).forEach((set, index) => {
            const setId = set.id?.trim()
            if (!setId) return
            membership.set(setId, { serieId: id, serieName, order: index, brief: set })
          })
        } catch {
          // Una serie caída no vacía el explorador japonés.
        }
      }),
  )

  const grouped = new Map<string, CatalogSet[]>()
  const seen = new Set<string>()
  sets.forEach((row, index) => {
    const id = row.id?.trim() ?? ''
    if (!id || seen.has(id) || isChineseSetId(id) || isJapanesePocket(id, row.logo, row.symbol)) return
    const home = membership.get(id)
    if (home?.serieId === 'tcgp') return
    seen.add(id)
    const serieId = home?.serieId || 'misc'
    const printed = clean(row.name) || clean(home?.brief?.name) || id
    const name = readableJapaneseSetName(id, printed)
    const logo = asset(row.logo) || asset(home?.brief?.logo) || (serieId !== 'misc' ? `https://assets.tcgdex.net/ja/${serieId}/${id}/logo` : null)
    const catalog: CatalogSet = {
      id,
      serieId,
      serieNameEn: readableJapaneseSerieName(serieId, home?.serieName || serieId),
      serieNameLatam: readableJapaneseSerieName(serieId, home?.serieName || serieId),
      nameLatam: name,
      nameEn: name,
      nameSpain: name,
      searchTerms: unique([name, id]),
      logoUrls: logoChain(logo, logo),
      logoPtcg: null,
      symbolUrl: symbolAsset(row.symbol || home?.brief?.symbol),
      releaseDate: clean(row.releaseDate) || clean(home?.brief?.releaseDate) || null,
      cardCountOfficial: positive(row.cardCount?.official) ?? positive(home?.brief?.cardCount?.official),
      cardCountTotal: positive(row.cardCount?.total) ?? positive(home?.brief?.cardCount?.total),
    }
    const bucket = grouped.get(serieId) ?? []
    bucket.push(catalog)
    grouped.set(serieId, bucket)
    void index
  })

  return [...grouped.entries()]
    .map(([id, serieSets]) => ({
      id,
      nameLatam: serieSets[0]?.serieNameLatam || id,
      nameEn: serieSets[0]?.serieNameEn || id,
      sets: [...serieSets].reverse(),
    }))
    .sort((left, right) => (JP_SERIE_RANK[left.id] ?? 40) - (JP_SERIE_RANK[right.id] ?? 40))
}

function readJapaneseStored(): StoredCatalog | null {
  return jpMemory?.series.length ? jpMemory : null
}

function writeJapaneseStored(value: StoredCatalog) {
  if (value.series.length === 0) return
  jpMemory = value
}

export async function getSetCards(
  setId: string,
  hint?: { nameEn?: string; searchTerms?: string[] },
): Promise<{ cards: SetCard[]; releaseDate: string | null }> {
  const cached = cardMemory.get(setId)
  if (cached) return cached
  return dedupe(`set-cards:${setId}`, async () => {
    const hit = cardMemory.get(setId)
    if (hit) return hit
    const [english, spanish] = await Promise.all([
      fetchJson<SetDetail>(`${API}/en/sets/${encodeURIComponent(setId)}`),
      fetchJson<SetDetail>(`${API}/es/sets/${encodeURIComponent(setId)}`),
    ])
    const total =
      positive(english?.cardCount?.total) ??
      positive(spanish?.cardCount?.total) ??
      positive(english?.cardCount?.official) ??
      positive(spanish?.cardCount?.official)
    const serieId = clean(english?.serie?.id) || clean(spanish?.serie?.id) || guessSerie(setId) || ''
    const byId = new Map<string, SetCard>()
    for (const row of english?.cards ?? []) addCard(byId, row, 'en', total, serieId, setId)
    for (const row of spanish?.cards ?? []) addCard(byId, row, 'es', total, serieId, setId)
    const cards = [...byId.values()].sort((a, b) => compareLocalId(a.localId, b.localId))
    if (cards.some((card) => !card.imageFromApi) || setId === '30th' || setId === '30th-c') {
      await fillMissingCardImages(setId, hint?.nameEn ?? english?.name ?? '', cards)
    }
    const checklist = {
      cards,
      releaseDate: clean(english?.releaseDate) || clean(spanish?.releaseDate) || null,
    }
    if (cards.length > 0) cardMemory.set(setId, checklist)
    return checklist
  })
}

export function setIdFromCard(cardId: string): string {
  const raw = cardId.startsWith('ja:') ? cardId.slice(3) : cardId
  const dash = raw.lastIndexOf('-')
  return dash > 0 ? raw.slice(0, dash) : raw
}

export function collectionTarget(set: CatalogSet): number | null {
  return set.cardCountTotal ?? set.cardCountOfficial
}

function preferMarketArt(card: SetCard): boolean {
  if (!card.imageMarket) return false
  const setId = setIdFromCard(card.id)
  if (setId === '30th-c' || !card.imageFromApi) return true
  if (setId !== '30th') return false
  if (!/^\d+$/.test(card.localId.trim())) return true
  const numeric = Number(card.localId)
  return Number.isFinite(numeric) && numeric > 161
}

export function cardImageSources(card: SetCard, language: CardLanguage): string[] {
  const urls: string[] = []
  const push = (base: string | null, ext: 'webp' | 'png') => {
    const url = sizedCard(base, ext)
    if (url && !urls.includes(url)) urls.push(url)
  }
  const pushMarket = () => {
    if (card.imageMarket && !urls.includes(card.imageMarket)) urls.push(card.imageMarket)
  }
  if (preferMarketArt(card)) pushMarket()
  if (language === 'JP') {
    push(card.imageEn || card.imageEs, 'webp')
    push(card.imageEn || card.imageEs, 'png')
    pushMarket()
    return urls
  }
  const active = language === 'EN' ? card.imageEn : card.imageEs
  const english = language === 'EN' ? null : card.imageEn
  push(active, 'webp')
  push(english, 'webp')
  pushMarket()
  push(active, 'png')
  push(english, 'png')
  return urls
}

async function loadCatalog(): Promise<SetSerie[]> {
  let marketDates: Map<string, string> | null = null
  const pendingDates = loadMarketDates().then((dates) => {
    marketDates = dates
    return dates
  })
  const [english, spanish, latam, seriesEn] = await Promise.all([
    fetchJson<RawBrief[]>(`${API}/en/sets`),
    fetchOptional<RawBrief[]>(`${API}/es/sets`),
    fetchOptional<RawBrief[]>(`${API}/es-mx/sets`),
    fetchJson<RawBrief[]>(`${API}/en/series`),
  ])
  if (!english) throw new Error('No pude consultar las expansiones.')

  const esById = new Map((spanish ?? []).filter((set) => set.id).map((set) => [set.id as string, set]))
  const mxById = new Map((latam ?? []).filter((set) => set.id).map((set) => [set.id as string, set]))
  const membership = await serieMembership(seriesEn ?? [])
  const build = (dates: Map<string, string>) => buildCatalog(english, spanish ?? [], esById, mxById, membership, dates)
  if (marketDates) return build(marketDates)
  // Las fechas vienen de otra API, a veces lenta: el catálogo se muestra sin ellas y se completa al llegar.
  pendingCatalogDates = pendingDates.then(
    (dates) =>
      new Promise<void>((resolve) => {
        // En otro turno: `refreshCatalog` guarda antes la versión sin fechas.
        window.setTimeout(() => {
          if (dates.size > 0) {
            memory = { savedAt: Date.now(), series: build(dates) }
            notifyCatalog(memory.series)
          }
          resolve()
        }, 0)
      }),
  )
  return build(new Map())
}

function buildCatalog(
  english: RawBrief[],
  spanish: RawBrief[],
  esById: Map<string, RawBrief>,
  mxById: Map<string, RawBrief>,
  membership: Map<string, SerieHome>,
  marketDates: Map<string, string>,
): SetSerie[] {
  const seen = new Set<string>()
  const grouped = new Map<string, CatalogSet[]>()

  function pushSet(row: RawBrief | null, id: string) {
    if (!id || seen.has(id) || isPocket(id, row?.logo, row?.symbol)) return
    const es = esById.get(id)
    const mx = mxById.get(id)
    if (isPocket(id, es?.logo, es?.symbol) || isPocket(id, mx?.logo, mx?.symbol)) return
    const home = membership.get(id) ?? { serieId: 'misc', nameEn: 'Miscellaneous', nameEs: 'Otras / Promos', order: 0, brief: null }
    if (home.serieId === 'tcgp' || isPocket(id, home.brief?.logo, home.brief?.symbol)) return
    seen.add(id)
    const bucket = grouped.get(home.serieId) ?? []
    bucket.push(toCatalogSet(id, row, es, mx, home, marketDates))
    grouped.set(home.serieId, bucket)
  }

  for (const row of english) pushSet(row, row.id?.trim() ?? '')
  for (const row of spanish) pushSet(row, row.id?.trim() ?? '')
  for (const [id, home] of membership) pushSet(home.brief, id)

  return [...grouped.entries()]
    .map(([id, sets]) => ({
      id,
      nameLatam: SERIE_LATAM[id] || sets[0]?.serieNameLatam || id,
      nameEn: sets[0]?.serieNameEn || id,
      sets: sets.sort((a, b) => (membership.get(b.id)?.order ?? 0) - (membership.get(a.id)?.order ?? 0)),
    }))
    .sort((a, b) => (SERIE_RANK[a.id] ?? 40) - (SERIE_RANK[b.id] ?? 40))
}

function toCatalogSet(
  id: string,
  en: RawBrief | null,
  es: RawBrief | undefined,
  mx: RawBrief | undefined,
  home: SerieHome,
  marketDates: Map<string, string>,
): CatalogSet {
  const enName = clean(en?.name) || clean(home.brief?.name) || clean(es?.name) || id
  const esName = clean(es?.name) || enName
  const resolved = resolveSetNames(id, enName, esName)
  const dictionary = SET_NAMES_LATAM[id]
  const nameLatam = dictionary ? resolved.primaryLatam : clean(mx?.name) || resolved.primaryLatam
  // Solo logos que el catálogo declara: las rutas adivinadas dan 404 y retrasan la portada.
  const apiEnLogo = asset(en?.logo) || asset(home.brief?.logo)
  const apiEsLogo = asset(es?.logo) || asset(mx?.logo)
  return {
    id,
    serieId: home.serieId,
    serieNameEn: home.nameEn,
    serieNameLatam: SERIE_LATAM[home.serieId] || home.nameEs || home.nameEn,
    nameLatam,
    nameEn: resolved.nameEn,
    nameSpain: resolved.nameSpain,
    searchTerms: unique([...resolved.searchTerms, clean(mx?.name)]),
    logoUrls: logoChain(apiEsLogo, apiEnLogo),
    logoPtcg:
      marketDates.get(`logo-id:${id.toLowerCase()}`) ||
      marketDates.get(`logo-id:${pokemonTcgSetId(id).toLowerCase()}`) ||
      marketDates.get(`logo-name:${foldDateName(enName)}`) ||
      marketDates.get(`logo-name:${foldDateName(enName).replace(/\bcelebration\b/g, '').replace(/\s+/g, ' ').trim()}`) ||
      null,
    symbolUrl: symbolAsset(en?.symbol || es?.symbol || mx?.symbol || home.brief?.symbol),
    releaseDate:
      clean(en?.releaseDate) ||
      clean(es?.releaseDate) ||
      clean(home.brief?.releaseDate) ||
      marketDates.get(`id:${id}`) ||
      marketDates.get(`name:${foldDateName(enName)}`) ||
      null,
    cardCountOfficial: positive(en?.cardCount?.official) ?? positive(es?.cardCount?.official) ?? positive(home.brief?.cardCount?.official),
    cardCountTotal: positive(en?.cardCount?.total) ?? positive(es?.cardCount?.total) ?? positive(home.brief?.cardCount?.total),
  }
}

/** Archivos en `public/logos/`. Van antes que cualquier API. */
export const LOCAL_SET_LOGOS: Record<string, { es?: string; en?: string }> = {
  me06: { es: '/logos/me06-es.webp', en: '/logos/me06-en.webp' },
  '30th-c': { es: '/logos/30th-c-es.webp', en: '/logos/30th-c-en.webp' },
  mep: { es: '/logos/mep.webp', en: '/logos/mep.webp' },
  mee: { es: '/logos/mee.webp', en: '/logos/mee.webp' },
}

export function getSetLogoCandidates(set: CatalogSet, lang: CardLanguage): string[] {
  if (lang === 'JP') {
    const urls: string[] = []
    const push = (url: string | null | undefined) => {
      const cleanUrl = url?.trim() ?? ''
      if (!cleanUrl || urls.includes(cleanUrl) || isCardBackUrl(cleanUrl)) return
      urls.push(cleanUrl)
    }
    push(japaneseLocalLogo(set.id))
    for (const url of set.logoUrls ?? []) push(url)
    return urls
  }
  const local = LOCAL_SET_LOGOS[set.id]
  const override = SET_LOGO_OVERRIDES[set.id]
  const urls: string[] = []
  const active: 'es' | 'en' = lang === 'EN' ? 'en' : 'es'
  const other: 'es' | 'en' = active === 'en' ? 'es' : 'en'
  const push = (url: string | null | undefined) => {
    const cleanUrl = url?.trim() ?? ''
    if (!cleanUrl || urls.includes(cleanUrl) || isCardBackUrl(cleanUrl)) return
    urls.push(cleanUrl)
  }
  const pushLocal = (dexLang: 'es' | 'en') => {
    push(dexLang === 'en' ? local?.en : local?.es)
    push(localLogoUrl(`${set.id}-${dexLang}.webp`))
  }
  const pushCatalogLogos = (targetLang: 'es' | 'en') => {
    for (const url of set.logoUrls ?? []) {
      const isEsUrl = /\/es(?:-mx)?\//i.test(url)
      if (targetLang === 'es' ? isEsUrl : !isEsUrl) push(url)
    }
  }
  const pushApi = (dexLang: 'es' | 'en') => {
    push(dexLang === 'en' ? override?.en : override?.es)
    pushCatalogLogos(dexLang)
  }
  // 1. Local del idioma activo y genérico. 2. API activa. 3. El otro idioma. 4. Logo oficial.
  pushLocal(active)
  push(localLogoUrl(`${set.id}.webp`))
  pushApi(active)
  pushLocal(other)
  pushApi(other)
  push(officialPtcgLogo(set.logoPtcg))
  return urls
}

function officialPtcgLogo(url: string | null): string | null {
  if (!url || isCardBackUrl(url)) return null
  return url
}

function isCardBackUrl(url: string): boolean {
  return url.includes('images.pokemontcg.io/')
}

function pokemonTcgSetId(setId: string): string {
  if (setId === '30th') return 'me55'
  if (setId === '30th-c') return 'me55c'
  const mega = /^me0*(\d+)(?:\.(\d+))?$/i.exec(setId)
  if (mega) return mega[2] ? `me${Number(mega[1])}pt${mega[2]}` : `me${Number(mega[1])}`
  const scarlet = /^sv0*(\d+)(?:\.(\d+))?$/i.exec(setId)
  if (scarlet) return scarlet[2] ? `sv${Number(scarlet[1])}pt${scarlet[2]}` : `sv${Number(scarlet[1])}`
  return setId
}

function logoChain(esLogo: string | null, enLogo: string | null): string[] {
  const urls: string[] = []
  for (const base of [esLogo, enLogo]) {
    for (const url of expandLogo(base)) {
      if (!urls.includes(url)) urls.push(url)
    }
  }
  return urls
}

function expandLogo(base: string | null): string[] {
  if (!base) return []
  if (/\.(webp|png|jpe?g)$/i.test(base)) return [base]
  return [`${base}.webp`, `${base}.png`]
}

function guessSerie(setId: string): string | null {
  const id = setId.toLowerCase()
  if (id.startsWith('30th') || id.startsWith('me')) return 'me'
  const prefixes = ['swsh', 'hgss', 'ecard', 'tcgp', 'svp', 'sv', 'sm', 'xy', 'bw', 'dp', 'pl', 'pop', 'neo', 'base', 'col', 'gym']
  return prefixes.find((prefix) => id.startsWith(prefix)) ?? null
}

export type TcgcsvCardImages = {
  byNumber: Record<string, string>
  byName: Record<string, string>
}

type MediaCache<T> = { savedAt: number; value: T }

const coverMemory = new Map<string, string | null>()
const cardMediaMemory = new Map<string, TcgcsvCardImages>()
const coverInflight = new Map<string, Promise<string | null>>()
const cardMediaInflight = new Map<string, Promise<TcgcsvCardImages>>()

const JP_COVER_TTL_MS = 7 * 24 * 60 * 60 * 1000
const jpCoverMemory = new Map<string, { url: string | null; savedAt: number }>()
const jpCoverWaiters = new Map<string, { name: string; resolvers: Array<(url: string | null) => void> }>()
const jpCoverInflight = new Set<string>()
let jpCoverTimer = 0
let jpCoverActive = 0

function readJapaneseCoverCache(): Record<string, { url: string | null; savedAt: number }> {
  const covers: Record<string, { url: string | null; savedAt: number }> = {}
  for (const [id, row] of jpCoverMemory) {
    if (Date.now() - row.savedAt >= JP_COVER_TTL_MS) continue
    covers[id] = row
  }
  return covers
}

function writeJapaneseCoverCache(id: string, url: string | null) {
  jpCoverMemory.set(id.toLowerCase(), { url, savedAt: Date.now() })
}

async function fetchJapaneseCoverBatch(ids: string[]) {
  try {
    const { data, error } = await invokeFunction<{ covers?: unknown }>(
      'tcgcsv-prices',
      {
        mode: 'set-covers',
        market: 'jp',
        lang: 'ja',
        setCodes: ids,
        setNames: ids.map((id) => jpCoverWaiters.get(id)?.name ?? ''),
      },
      20000,
    )
    if (error || !data) throw new Error('covers')
    const covers = typeof data.covers === 'object' && data.covers ? (data.covers as Record<string, unknown>) : {}
    for (const id of ids) {
      const raw = covers[id] ?? covers[id.toLowerCase()] ?? covers[id.toUpperCase()]
      const url = typeof raw === 'string' && raw.startsWith('https://') ? upgradeTcgplayerImage(raw, 'grid') : null
      writeJapaneseCoverCache(id, url)
      const waiters = jpCoverWaiters.get(id)?.resolvers ?? []
      jpCoverWaiters.delete(id)
      for (const resolve of waiters) resolve(url)
    }
  } catch {
    for (const id of ids) {
      const waiters = jpCoverWaiters.get(id)?.resolvers ?? []
      jpCoverWaiters.delete(id)
      for (const resolve of waiters) resolve(null)
    }
  } finally {
    for (const id of ids) jpCoverInflight.delete(id)
  }
}

function flushJapaneseCovers() {
  while (jpCoverActive < 2) {
    const ids = [...jpCoverWaiters.keys()].filter((id) => !jpCoverInflight.has(id)).slice(0, 4)
    if (ids.length === 0) return
    for (const id of ids) jpCoverInflight.add(id)
    jpCoverActive += 1
    void fetchJapaneseCoverBatch(ids).finally(() => {
      jpCoverActive -= 1
      flushJapaneseCovers()
    })
  }
}

export function requestJapaneseCover(setId: string, setName = ''): Promise<string | null> {
  const key = setId.trim().toLowerCase()
  if (!key) return Promise.resolve(null)
  const memory = jpCoverMemory.get(key)
  if (memory && Date.now() - memory.savedAt < JP_COVER_TTL_MS) return Promise.resolve(memory.url)
  const stored = readJapaneseCoverCache()[key]
  if (stored) {
    jpCoverMemory.set(key, stored)
    return Promise.resolve(stored.url)
  }
  return new Promise((resolve) => {
    const current = jpCoverWaiters.get(key)
    if (current) {
      if (!current.name && setName.trim()) current.name = setName.trim()
      current.resolvers.push(resolve)
    } else {
      jpCoverWaiters.set(key, { name: setName.trim(), resolvers: [resolve] })
    }
    window.clearTimeout(jpCoverTimer)
    jpCoverTimer = window.setTimeout(flushJapaneseCovers, 40)
  })
}

export async function resolveSetCover(setCode: string, setNameEn: string, market: 'jp' | 'western' = 'western'): Promise<string | null> {
  const key = mediaKey(setCode, market)
  if (!key) return null
  if (coverMemory.has(key)) return coverMemory.get(key) ?? null
  const stored = readMedia<string | null>(COVER_KEY, key)
  if (typeof stored === 'string' && stored.startsWith('https://')) {
    coverMemory.set(key, stored)
    return stored
  }
  const pending = coverInflight.get(key)
  if (pending) return pending
  const request = fetchMedia(setCode.trim(), setNameEn, true, false, market)
    .then((media) => {
      const url = media.coverImageUrl
      if (url) {
        coverMemory.set(key, url)
        writeMedia(COVER_KEY, key, url)
      }
      return url
    })
    .finally(() => {
      coverInflight.delete(key)
    })
  coverInflight.set(key, request)
  return request
}

export async function loadSetCardImages(
  setCode: string,
  setNameEn: string,
  market: 'jp' | 'western' = 'western',
): Promise<TcgcsvCardImages> {
  const key = mediaKey(setCode, market)
  const empty = { byNumber: {}, byName: {} }
  if (!key) return empty
  const cached = cardMediaMemory.get(key)
  if (cached) return cached
  const stored = readMedia<TcgcsvCardImages>(CARD_MEDIA_KEY, key)
  if (stored) {
    cardMediaMemory.set(key, stored)
    return stored
  }
  const pending = cardMediaInflight.get(key)
  if (pending) return pending
  const request = fetchMedia(setCode.trim(), setNameEn, false, true, market)
    .then((media) => {
      const hasImages =
        Object.keys(media.cardImages.byNumber).length > 0 || Object.keys(media.cardImages.byName).length > 0
      if (hasImages) {
        cardMediaMemory.set(key, media.cardImages)
        writeMedia(CARD_MEDIA_KEY, key, media.cardImages)
      }
      return media.cardImages
    })
    .finally(() => {
      cardMediaInflight.delete(key)
    })
  cardMediaInflight.set(key, request)
  return request
}

export function cardImageFromTcgcsv(card: SetCard, maps: TcgcsvCardImages): string | null {
  const numberKey = normalizeCollector(card.localId)
  const byNumber = maps.byNumber[numberKey]
  if (typeof byNumber === 'string' && byNumber.startsWith('https://')) return byNumber
  const labelKey = normalizeCollector(card.numberLabel)
  if (labelKey && labelKey !== numberKey) {
    const byLabel = maps.byNumber[labelKey]
    if (typeof byLabel === 'string' && byLabel.startsWith('https://')) return byLabel
  }
  const named = imageByNameAndNumber(card, maps)
  if (named) return named
  // Las Mew RGB (`B`/`G`/`R`) no deben heredar la foto del Mew genérico del mismo set.
  if (!/^\d+$/.test(card.localId.trim())) return null
  const byName = maps.byName[marketNameKey(card.nameEn || card.name)]
  if (typeof byName === 'string' && byName.startsWith('https://')) return byName
  return null
}

function imageByNameAndNumber(card: SetCard, maps: TcgcsvCardImages): string | null {
  const wantedName = marketNameKey(card.nameEn || card.name)
  const wantedNumber = normalizeCollector(card.localId)
  if (!wantedName || !wantedNumber) return null
  const local = card.localId.trim().toLowerCase()
  const padded = /^\d+$/.test(card.localId.trim()) ? String(Number(card.localId)).padStart(3, '0') : local
  const prefixes = [`${wantedName} ${wantedNumber}`, `${wantedName} ${local}`, `${wantedName} ${padded}`]
  const hits = Object.entries(maps.byName).filter(([key, url]) => {
    if (typeof url !== 'string' || !url.startsWith('https://')) return false
    return prefixes.some((prefix) => key === prefix || key.startsWith(`${prefix} `))
  })
  return hits[0]?.[1] ?? null
}

async function fillMissingCardImages(setId: string, nameEn: string, cards: SetCard[], market: 'jp' | 'western' = 'western') {
  try {
    const maps = await loadSetCardImages(setId, nameEn, market)
    const pending: SetCard[] = []
    for (const card of cards) {
      const url = cardImageFromTcgcsv(card, maps)
      if (url) card.imageMarket = url
      else if (!card.imageFromApi) pending.push(card)
    }
    const groups = new Map<string, SetCard[]>()
    for (const card of pending) {
      const key = marketNameKey(card.nameEn || card.name)
      groups.set(key, [...(groups.get(key) ?? []), card])
    }
    for (const [key, list] of groups) {
      const halves = [`${key} top`, `${key} bottom`]
        .map((half) => maps.byName[half])
        .filter((url): url is string => typeof url === 'string' && url.startsWith('https://'))
      if (halves.length < list.length) continue
      const ordered = [...list].sort((left, right) => compareLocalId(left.localId, right.localId))
      ordered.forEach((card, index) => {
        card.imageMarket = halves[index] ?? null
      })
    }
  } catch {
    // La carta sigue sin foto de mercado si la función no responde.
  }
}

function mediaKey(setCode: string, market: 'jp' | 'western'): string {
  const key = setCode.trim().toLowerCase()
  return market === 'jp' ? `jp:${key}` : key
}

async function fetchMedia(
  setCode: string,
  setNameEn: string,
  needCover: boolean,
  needCards: boolean,
  market: 'jp' | 'western' = 'western',
): Promise<{ coverImageUrl: string | null; cardImages: TcgcsvCardImages }> {
  const empty = { coverImageUrl: null, cardImages: { byNumber: {}, byName: {} } }
  try {
    const { data, error } = await invokeFunction<{
      coverImageUrl?: unknown
      cardImages?: { byNumber?: unknown; byName?: unknown }
    }>('tcgcsv-prices', {
      mode: 'media',
      setCode,
      setNameEn,
      needCover,
      needCards,
      ...(market === 'jp' ? { market: 'jp', lang: 'ja' } : {}),
    })
    if (error || !data || typeof data !== 'object') return empty
    const payload = data
    const cover = typeof payload.coverImageUrl === 'string' && payload.coverImageUrl.startsWith('https://') ? payload.coverImageUrl : null
    return {
      coverImageUrl: cover,
      cardImages: {
        byNumber: stringMap(payload.cardImages?.byNumber),
        byName: stringMap(payload.cardImages?.byName),
      },
    }
  } catch {
    return empty
  }
}

function stringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [key, url] of Object.entries(value as Record<string, unknown>)) {
    if (typeof url === 'string' && url.startsWith('https://')) out[key] = url
  }
  return out
}

const mediaMemory = new Map<string, Map<string, MediaCache<unknown>>>()

function readMedia<T>(storageKey: string, setCode: string): T | undefined {
  const row = mediaMemory.get(storageKey)?.get(setCode) as MediaCache<T> | undefined
  if (!row || !Number.isFinite(row.savedAt) || Date.now() - row.savedAt >= TTL_MS) return undefined
  return row.value
}

function writeMedia<T>(storageKey: string, setCode: string, value: T) {
  const bucket = mediaMemory.get(storageKey) ?? new Map<string, MediaCache<unknown>>()
  bucket.set(setCode, { savedAt: Date.now(), value })
  mediaMemory.set(storageKey, bucket)
}

function marketNameKey(value: string): string {
  return value
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function normalizeCollector(value: string): string {
  const head = value.split('/')[0]?.trim() ?? ''
  if (/^\d+$/.test(head)) return String(Number(head))
  return head.toLowerCase()
}

function sizedCard(base: string | null, ext: 'webp' | 'png'): string | null {
  if (!base) return null
  const trimmed = base.replace(/\/+$/, '').replace(/\/low\.(?:webp|png|jpe?g)$/i, '').replace(/\.(?:webp|png|jpe?g)$/i, '')
  return `${trimmed}/low.${ext}`
}

export type SetQuote = {
  number: string
  name: string
  label?: string
  marketUsd: number | null
  rarity: string
  /** Acabados reales de la carta. Falta si la función todavía responde sin el detalle. */
  variants?: CardVariantPrice[]
}

function readQuoteVariants(value: unknown): CardVariantPrice[] {
  if (!Array.isArray(value)) return []
  return sortVariants(
    value.flatMap((row) => {
      const item = row as { key?: unknown; marketUsd?: unknown } | null
      if (typeof item?.key !== 'string' || !item.key.trim()) return []
      const usd = item.marketUsd
      return [{ id: item.key.trim(), tcgUsd: typeof usd === 'number' && Number.isFinite(usd) && usd > 0 ? usd : null, cmEur: null }]
    }),
  )
}

/** Variante de referencia de una carta del set y su precio en USD. */
export function baseQuote(quote: SetQuote | null): { variantId: string | null; tcgUsd: number | null } {
  const base = preferredVariant(quote?.variants ?? [])
  return base ? { variantId: base.id, tcgUsd: base.tcgUsd } : { variantId: null, tcgUsd: quote?.marketUsd ?? null }
}

const quoteMemory = new Map<string, SetQuote[]>()

export async function loadSetQuotes(
  setId: string,
  setNameEn: string,
  market: 'jp' | 'western' = 'western',
): Promise<SetQuote[]> {
  const key = mediaKey(setId, market)
  if (!key || key === 'jp:') return []
  const cached = quoteMemory.get(key)
  if (cached) return cached
  const stored = readMedia<SetQuote[]>(QUOTE_KEY, key)
  if (stored?.length) {
    quoteMemory.set(key, stored)
    return stored
  }
  return dedupe(`set-quotes:${key}`, async () => {
    const hit = quoteMemory.get(key)
    if (hit?.length) return hit
    try {
      const { data, error } = await invokeFunction<{ quotes?: unknown }>('tcgcsv-prices', {
        mode: 'quotes',
        setId: setId.trim(),
        setNameEn,
        ...(market === 'jp' ? { market: 'jp', lang: 'ja' } : {}),
      })
      if (error || !data || typeof data !== 'object') return []
      const rows = data.quotes
      if (!Array.isArray(rows)) return []
      const quotes = rows.flatMap((row) => {
        if (!row || typeof row !== 'object') return []
        const item = row as { number?: unknown; name?: unknown; label?: unknown; marketUsd?: unknown; rarity?: unknown; variants?: unknown }
        const number = typeof item.number === 'string' ? item.number : ''
        const name = typeof item.name === 'string' ? item.name : ''
        if (!number && !name) return []
        const marketUsd = typeof item.marketUsd === 'number' && Number.isFinite(item.marketUsd) && item.marketUsd > 0 ? item.marketUsd : null
        const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : undefined
        const variants = readQuoteVariants(item.variants)
        return [
          {
            number,
            name,
            label,
            marketUsd,
            rarity: typeof item.rarity === 'string' ? item.rarity : '',
            ...(variants.length > 0 ? { variants } : {}),
          },
        ]
      })
      if (quotes.length > 0) {
        quoteMemory.set(key, quotes)
        writeMedia(QUOTE_KEY, key, quotes)
      }
      return quotes
    } catch {
      return []
    }
  })
}

export type FeaturedCard = {
  id: string
  name: string
  localId: string
  numberLabel: string
  setName: string
  imageUrl: string | null
  imageFallbackUrl: string | null
  priceMxn: number | null
  rarity: string | null
  /** Variante del precio mostrado; null si la fuente no la dice. */
  variantId?: string | null
}

const FEATURED_SET_COUNT = 15
const FEATURED_PER_SET = 8
const FEATURED_BATCH = 24
/** Con menos cartas en caché no vale la pena adelantar una pantalla a medias. */
const FEATURED_FIRST_MIN = 12
const featuredMemory = new Map<string, FeaturedCard[]>()
const EXPLORE_BATCH_KEY = 'app-tcg.exploreBatch.v1'

function hashSeed(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state |= 0
    state = (state + 0x6d2b79f5) | 0
    let next = Math.imul(state ^ (state >>> 15), 1 | state)
    next = (next + Math.imul(next ^ (next >>> 7), 61 | next)) ^ next
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296
  }
}

function shuffleWithSeed<T>(items: T[], seed: string): T[] {
  const random = mulberry32(hashSeed(seed))
  const next = [...items]
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    const current = next[index]
    next[index] = next[swap]!
    next[swap] = current!
  }
  return next
}

function featuredEra(set: CatalogSet): 'recent' | 'classic' {
  const label = `${set.serieId} ${set.serieNameEn} ${set.id}`.toLowerCase()
  if (/(^|[^a-z])(me|sv)\d/.test(set.id.toLowerCase()) || /mega|scarlet|violet/.test(label)) return 'recent'
  return 'classic'
}

function pickFeaturedSets(sets: CatalogSet[], seed: string): CatalogSet[] {
  const usable = sets.filter((set) => (set.cardCountTotal ?? set.cardCountOfficial ?? 0) >= 20)
  const recent = shuffleWithSeed(
    usable.filter((set) => featuredEra(set) === 'recent'),
    `${seed}:recent`,
  )
  const classic = shuffleWithSeed(
    usable.filter((set) => featuredEra(set) === 'classic'),
    `${seed}:classic`,
  )
  const chosen: CatalogSet[] = []
  const seen = new Set<string>()
  const push = (set: CatalogSet | undefined) => {
    if (!set || seen.has(set.id) || chosen.length >= FEATURED_SET_COUNT) return
    seen.add(set.id)
    chosen.push(set)
  }
  const recentTake = Math.min(8, recent.length)
  const classicTake = Math.min(FEATURED_SET_COUNT - recentTake, classic.length)
  for (const set of recent.slice(0, recentTake)) push(set)
  for (const set of classic.slice(0, classicTake)) push(set)
  for (const set of shuffleWithSeed(usable, `${seed}:fill`)) push(set)
  return chosen
}

function cacheNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function usableImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const url = value.trim()
  return url.startsWith('https://') ? url : null
}

function cachePriceMxn(
  row: { tcg_usd?: unknown; cm_eur?: unknown; base_en_mxn?: unknown; latam_mxn?: unknown; rarity?: unknown },
  language: CardLanguage,
  fx: { usdToMxn: number; eurToMxn: number },
): number | null {
  const tcgUsd = cacheNumber(row.tcg_usd)
  const cmEur = cacheNumber(row.cm_eur)
  const rarity = typeof row.rarity === 'string' ? row.rarity : ''
  if (tcgUsd != null || cmEur != null) {
    const price = calculateCardPrices({
      tcgUsd,
      marketUsd: tcgUsd,
      cmEur,
      usdToMxn: fx.usdToMxn,
      eurToMxn: fx.eurToMxn,
      rarity,
      condition: 'NM',
      language,
    }).intercambio
    if (price != null && price > 0) return price
  }
  const base = cacheNumber(row.base_en_mxn)
  const latam = cacheNumber(row.latam_mxn)
  const stored = language === 'ES-LATAM' ? (latam ?? base) : language === 'JP' ? (base ?? latam) : (base ?? latam)
  return stored != null && stored > 0 ? stored : null
}

async function loadCachedFeatured(
  language: CardLanguage,
  fx: { usdToMxn: number; eurToMxn: number },
): Promise<FeaturedCard[]> {
  const rows: FeaturedCard[] = []
  for (let from = 0; from < 4000; from += 1000) {
    const { data, error } = await supabase
      .from('card_prices_cache')
      .select('card_id, name_en, name_es, set_name, local_id, rarity, image_url, tcg_usd, cm_eur, base_en_mxn, latam_mxn, variants_pricing')
      .range(from, from + 999)
      .abortSignal(AbortSignal.timeout(9000))
    if (error) break
    const page = data ?? []
    for (const row of page) {
      if (typeof row.card_id !== 'string' || !row.card_id.trim()) continue
      const japanese = row.card_id.startsWith('ja:')
      if (language === 'JP' ? !japanese : japanese) continue
      const imageUrl = usableImageUrl(row.image_url)
      if (!imageUrl) continue
      if (language === 'ES-LATAM' && !(cacheNumber(row.latam_mxn) != null && (cacheNumber(row.latam_mxn) ?? 0) > 0)) continue
      if (language === 'EN' && !(cacheNumber(row.base_en_mxn) != null && (cacheNumber(row.base_en_mxn) ?? 0) > 0) && !(cacheNumber(row.tcg_usd) != null && (cacheNumber(row.tcg_usd) ?? 0) > 0)) {
        continue
      }
      const priceMxn = cachePriceMxn(row, language, fx)
      if (priceMxn == null) continue
      const nameEn = typeof row.name_en === 'string' ? row.name_en.trim() : ''
      const nameEs = typeof row.name_es === 'string' ? row.name_es.trim() : ''
      const name = language === 'EN' ? nameEn || nameEs : nameEs || nameEn
      if (!name) continue
      const localId = typeof row.local_id === 'string' && row.local_id.trim() ? row.local_id.trim() : row.card_id
      rows.push({
        id: row.card_id,
        name,
        localId,
        numberLabel: localId,
        setName: typeof row.set_name === 'string' && row.set_name.trim() ? row.set_name.trim() : 'Pokémon TCG',
        imageUrl,
        imageFallbackUrl: imageUrl,
        priceMxn,
        rarity: typeof row.rarity === 'string' && row.rarity.trim() ? row.rarity.trim() : null,
        variantId: variantOfPrice(row.variants_pricing, cacheNumber(row.tcg_usd), cacheNumber(row.cm_eur)),
      })
    }
    if (page.length < 1000) break
  }
  return rows
}

async function loadFeaturedFromSet(
  set: CatalogSet,
  language: CardLanguage,
  fx: { usdToMxn: number; eurToMxn: number },
  seed: string,
): Promise<FeaturedCard[]> {
  const japanese = language === 'JP'
  const [cards, quotes] = await Promise.all([
    japanese
      ? getJapaneseSetCards(set.id).then((detail) => detail.cards)
      : getSetCards(set.id, { nameEn: set.nameEn, searchTerms: set.searchTerms }).then((detail) => detail.cards),
    loadSetQuotes(set.id, set.nameEn, japanese ? 'jp' : 'western'),
  ])
  const setName = language === 'EN' ? set.nameEn : set.nameLatam
  const priced = cards
    .filter((card) => (language === 'EN' ? Boolean(card.nameEn) : Boolean(card.name)))
    .map((card) => {
      const sources = cardImageSources(card, language)
      const quote = quoteForCard(card, quotes)
      const base = baseQuote(quote)
      const priceMxn =
        quote && base.tcgUsd != null
          ? calculateCardPrices({
              tcgUsd: base.tcgUsd,
              marketUsd: base.tcgUsd,
              cmEur: null,
              usdToMxn: fx.usdToMxn,
              eurToMxn: fx.eurToMxn,
              rarity: quote.rarity,
              condition: 'NM',
              language,
            }).intercambio
          : null
      return {
        id: card.id,
        name: language === 'EN' ? card.nameEn : card.name,
        localId: card.localId,
        numberLabel: card.numberLabel,
        setName,
        imageUrl: usableImageUrl(sources[0]) ?? usableImageUrl(card.imageMarket),
        imageFallbackUrl: usableImageUrl(sources[1]) ?? usableImageUrl(card.imageMarket),
        priceMxn,
        rarity: quote?.rarity ?? null,
        variantId: base.variantId,
      }
    })
    .filter((card) => Boolean(card.imageUrl) && card.priceMxn != null && card.priceMxn > 0)
  return shuffleWithSeed(priced, `${seed}:${set.id}:${language}`).slice(0, FEATURED_PER_SET)
}

export function readPreviousExploreBatch(): string[] {
  try {
    const raw = sessionStorage.getItem(EXPLORE_BATCH_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  } catch {
    return []
  }
}

export function writeExploreBatch(ids: string[]) {
  try {
    sessionStorage.setItem(EXPLORE_BATCH_KEY, JSON.stringify(ids.slice(0, FEATURED_BATCH)))
  } catch {
    // El navegador puede bloquear sessionStorage.
  }
}

function avoidPreviousBatch(cards: FeaturedCard[], previousIds: string[]): FeaturedCard[] {
  if (previousIds.length === 0) return cards
  const previous = new Set(previousIds)
  const fresh = cards.filter((card) => !previous.has(card.id))
  const repeated = cards.filter((card) => previous.has(card.id))
  if (fresh.length < Math.min(FEATURED_BATCH, cards.length)) return cards
  return [...fresh, ...repeated]
}

export async function loadFeaturedCards(
  language: CardLanguage,
  seed = 'kardexia',
  previousIds: string[] = [],
  onFirst?: (cards: FeaturedCard[]) => void,
): Promise<FeaturedCard[]> {
  const memoryKey = `${language}:${seed}:${previousIds.join(',')}`
  const cached = featuredMemory.get(memoryKey)
  if (cached) return cached

  const fxReady = getFxRates()
  // Una sola consulta a nuestra base: la primera pantalla no espera al catálogo de expansiones.
  let first: FeaturedCard[] = []
  const cachedReady = fxReady
    .then((rates) => loadCachedFeatured(language, rates))
    .catch(() => [] as FeaturedCard[])
    .then((cards) => {
      if (onFirst && cards.length >= FEATURED_FIRST_MIN) {
        first = avoidPreviousBatch(shuffleWithSeed(cards, `${seed}:${language}:first`), previousIds).slice(0, FEATURED_BATCH)
        onFirst(first)
      }
      return cards
    })

  const series = language === 'JP' ? await listJapaneseSetSeries() : await listSetSeries()
  const sets = pickFeaturedSets(
    series.flatMap((serie) => serie.sets),
    `${seed}:${language}`,
  )
  const fx = await fxReady
  const [cachedCards, batches] = await Promise.all([
    cachedReady,
    Promise.allSettled(sets.map((set) => loadFeaturedFromSet(set, language, fx, seed))),
  ])
  const mixed: FeaturedCard[] = []
  const seen = new Set<string>()
  const push = (card: FeaturedCard) => {
    if (seen.has(card.id)) return
    seen.add(card.id)
    mixed.push(card)
  }
  for (const card of shuffleWithSeed(cachedCards, `${seed}:${language}:cache`)) push(card)
  for (const batch of batches) {
    if (batch.status !== 'fulfilled') continue
    for (const card of batch.value) push(card)
  }
  const shuffled = avoidPreviousBatch(shuffleWithSeed(mixed, `${seed}:${language}`), previousIds).filter(
    (card) => Boolean(usableImageUrl(card.imageUrl) || usableImageUrl(card.imageFallbackUrl)),
  )
  // Lo que ya se ve no cambia de lugar: el resto se agrega debajo.
  const shownIds = new Set(first.map((card) => card.id))
  const ordered = [...first, ...shuffled.filter((card) => !shownIds.has(card.id))]
  featuredMemory.set(memoryKey, ordered)
  return ordered
}

export function quoteForCard(card: SetCard, quotes: SetQuote[]): SetQuote | null {
  const number = normalizeCollector(card.localId)
  const name = marketNameKey(card.nameEn || card.name)
  const byNumber = quotes.filter((quote) => quote.number === number)
  const sameName = byNumber.filter((quote) => quote.name === name || quote.name.startsWith(`${name} `))
  // `Squirtle (Poke Ball Pattern)` comparte número con `Squirtle`: gana el producto sin paréntesis.
  const named = sameName.find((quote) => !quote.label?.includes('(')) ?? sameName[0]
  if (named) return named
  if (byNumber.length === 1) return byNumber[0]
  const byName = quotes.filter((quote) => quote.name === name || quote.name.replace(/\s+\d{1,3}[a-z]?$/, '') === name)
  if (byName.length === 1) return byName[0]
  return byName.find((quote) => quote.marketUsd != null) ?? null
}

async function loadMarketDates(): Promise<Map<string, string>> {
  const dates = new Map<string, string>()
  try {
    const response = await fetchWithTimeout('https://api.pokemontcg.io/v2/sets?pageSize=250&select=id,name,releaseDate,images')
    if (!response.ok) return dates
    const body = (await response.json()) as { data?: { id?: string; name?: string; releaseDate?: string; images?: { logo?: string } }[] }
    for (const row of body.data ?? []) {
      const id = clean(row.id).toLowerCase()
      const name = foldDateName(row.name ?? '')
      const shortName = name.replace(/\bcelebration\b/g, '').replace(/\s+/g, ' ').trim()
      const logo = clean(row.images?.logo)
      if (logo.startsWith('https://') && !logo.includes('images.pokemontcg.io/')) {
        if (id) dates.set(`logo-id:${id}`, logo)
        if (name && !dates.has(`logo-name:${name}`)) dates.set(`logo-name:${name}`, logo)
        if (shortName && !dates.has(`logo-name:${shortName}`)) dates.set(`logo-name:${shortName}`, logo)
      }
      const date = clean(row.releaseDate).replace(/\//g, '-')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
      if (id) dates.set(`id:${id}`, date)
      if (name && !dates.has(`name:${name}`)) dates.set(`name:${name}`, date)
    }
  } catch {
    // El explorador sigue sin fecha si el listado de Pokémon TCG no responde.
  }
  return dates
}

function foldDateName(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

async function serieMembership(series: RawBrief[]): Promise<Map<string, SerieHome>> {
  const map = new Map<string, SerieHome>()
  await Promise.all(
    series
      .map((serie) => serie.id?.trim() ?? '')
      .filter((id) => id && id !== 'tcgp')
      .map(async (id) => {
        try {
          const [english, spanish] = await Promise.all([
            fetchJson<SeriesDetail>(`${API}/en/series/${encodeURIComponent(id)}`),
            fetchOptional<SeriesDetail>(`${API}/es/series/${encodeURIComponent(id)}`),
          ])
          const nameEn = clean(english?.name) || id
          const nameEs = clean(spanish?.name) || nameEn
          ;(english?.sets ?? []).forEach((set, index) => {
            const setId = set.id?.trim()
            if (!setId) return
            map.set(setId, { serieId: id, nameEn, nameEs, order: index, brief: set })
          })
        } catch {
          // Una serie caída no vacía el resto del explorador.
        }
      }),
  )
  return map
}

function addCard(
  byId: Map<string, SetCard>,
  row: { id?: string; localId?: string; name?: string; image?: string },
  lang: 'en' | 'es',
  total: number | null,
  serieId: string,
  setId: string,
) {
  const id = row.id?.trim()
  if (!id) return
  const localId = clean(row.localId) || (id.includes('-') ? id.slice(id.lastIndexOf('-') + 1) : id)
  const name = clean(row.name) || id
  const fromApi = Boolean(asset(row.image))
  const image = asset(row.image) || (lang === 'en' && serieId ? `https://assets.tcgdex.net/en/${serieId}/${setId}/${localId}` : null)
  const current = byId.get(id)
  if (!current) {
    byId.set(id, {
      id,
      localId,
      name,
      nameEn: lang === 'en' ? name : '',
      numberLabel: total ? `${stripNumber(localId)}/${total}` : stripNumber(localId),
      imageEs: lang === 'es' ? image : null,
      imageEn: lang === 'en' ? image : null,
      imageMarket: null,
      imageFromApi: fromApi,
    })
    return
  }
  if (fromApi) current.imageFromApi = true
  if (lang === 'es') {
    current.name = name
    current.imageEs = image ?? current.imageEs
    return
  }
  current.nameEn = name
  current.imageEn = image ?? current.imageEn
}

function compareLocalId(left: string, right: string): number {
  const leftNumber = /^\d+$/.test(left)
  const rightNumber = /^\d+$/.test(right)
  if (leftNumber && rightNumber) return Number(left) - Number(right)
  if (leftNumber) return -1
  if (rightNumber) return 1
  return left.localeCompare(right, 'en', { numeric: true })
}

function stripNumber(localId: string): string {
  return /^\d+$/.test(localId) ? String(Number(localId)) : localId
}

function isPocket(id: string, logo?: string | null, symbol?: string | null): boolean {
  if (/^(?:tcgp|a[123]|p-a)/i.test(id)) return true
  return /\/tcgp\//i.test(`${logo ?? ''} ${symbol ?? ''}`)
}

function asset(base: string | null | undefined): string | null {
  const trimmed = clean(base)
  if (!trimmed) return null
  return trimmed.replace(/\/+$/, '')
}

/** TCGdex entrega la ruta del símbolo sin extensión. */
function symbolAsset(base: string | null | undefined): string | null {
  const url = asset(base)
  return url && !/\.(?:webp|png|jpe?g|svg)$/i.test(url) ? `${url}.webp` : url
}

function positive(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value) : value
  if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric <= 0) return null
  return numeric
}

function clean(value: string | null | undefined): string {
  return value?.replace(/\s+/g, ' ').trim() ?? ''
}

function unique(values: string[]): string[] {
  const seen = new Set<string>()
  const terms: string[] = []
  for (const value of values) {
    const key = value.toLowerCase()
    if (!value || seen.has(key)) continue
    seen.add(key)
    terms.push(value)
  }
  return terms
}

async function fetchOptional<T>(url: string): Promise<T | null> {
  try {
    return await fetchJson<T>(url)
  } catch {
    return null
  }
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const response = await fetchWithTimeout(url)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`TCGdex respondió ${response.status}`)
  return (await response.json()) as T
}

function readStored(): StoredCatalog | null {
  return memory?.series.length ? memory : null
}

function writeStored(value: StoredCatalog) {
  if (value.series.length === 0) return
  memory = value
}
