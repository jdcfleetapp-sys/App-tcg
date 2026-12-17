import { SET_NAMES_LATAM, resolveSetNames } from '../data/setNamesLatam'

const TTL_MS = 24 * 60 * 60 * 1000
const STORAGE_KEY = 'app_tcg_sets_v2'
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
  logoUrl: string | null
  logoFallbackUrl: string | null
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
  imageUrl: string | null
  imageFallbackUrl: string | null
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
const cardMemory = new Map<string, { cards: SetCard[]; releaseDate: string | null }>()

export async function listSetSeries(): Promise<SetSerie[]> {
  if (memory && Date.now() - memory.savedAt < TTL_MS) return memory.series
  const stored = readStored()
  if (stored) {
    memory = stored
    return stored.series
  }
  const series = await loadCatalog()
  memory = { savedAt: Date.now(), series }
  writeStored(memory)
  return series
}

export async function getSetCards(setId: string): Promise<{ cards: SetCard[]; releaseDate: string | null }> {
  const cached = cardMemory.get(setId)
  if (cached) return cached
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
  for (const row of english?.cards ?? []) addCard(byId, row, 'en', total)
  for (const row of spanish?.cards ?? []) addCard(byId, row, 'es', total)
  for (const card of byId.values()) attachEnglishImage(card, serieId, setId)
  const cards = [...byId.values()].sort((a, b) => compareLocalId(a.localId, b.localId))
  const checklist = {
    cards,
    releaseDate: clean(english?.releaseDate) || clean(spanish?.releaseDate) || null,
  }
  cardMemory.set(setId, checklist)
  return checklist
}

export function setIdFromCard(cardId: string): string {
  const dash = cardId.lastIndexOf('-')
  return dash > 0 ? cardId.slice(0, dash) : cardId
}

export function collectionTarget(set: CatalogSet): number | null {
  return set.cardCountTotal ?? set.cardCountOfficial
}

async function loadCatalog(): Promise<SetSerie[]> {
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
    bucket.push(toCatalogSet(id, row, es, mx, home))
    grouped.set(home.serieId, bucket)
  }

  for (const row of english) pushSet(row, row.id?.trim() ?? '')
  for (const row of spanish ?? []) pushSet(row, row.id?.trim() ?? '')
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

function toCatalogSet(id: string, en: RawBrief | null, es: RawBrief | undefined, mx: RawBrief | undefined, home: SerieHome): CatalogSet {
  const enName = clean(en?.name) || clean(home.brief?.name) || clean(es?.name) || id
  const esName = clean(es?.name) || enName
  const resolved = resolveSetNames(id, enName, esName)
  const dictionary = SET_NAMES_LATAM[id]
  const nameLatam = dictionary ? resolved.primaryLatam : clean(mx?.name) || resolved.primaryLatam
  const serieId = home.serieId === 'misc' ? guessSerie(id) ?? 'misc' : home.serieId
  const apiEnLogo = asset(en?.logo) || asset(home.brief?.logo)
  const apiEsLogo = asset(es?.logo) || asset(mx?.logo)
  const enLogo = apiEnLogo || synthesizedLogo('en', serieId, id)
  const logos = logoPair(apiEsLogo, enLogo)
  return {
    id,
    serieId: home.serieId,
    serieNameEn: home.nameEn,
    serieNameLatam: SERIE_LATAM[home.serieId] || home.nameEs || home.nameEn,
    nameLatam,
    nameEn: resolved.nameEn,
    nameSpain: resolved.nameSpain,
    searchTerms: unique([...resolved.searchTerms, clean(mx?.name)]),
    logoUrl: logos.primary,
    logoFallbackUrl: logos.fallback,
    symbolUrl: asset(en?.symbol || es?.symbol || mx?.symbol || home.brief?.symbol || null),
    releaseDate: clean(en?.releaseDate) || clean(es?.releaseDate) || clean(home.brief?.releaseDate) || null,
    cardCountOfficial: positive(en?.cardCount?.official) ?? positive(es?.cardCount?.official) ?? positive(home.brief?.cardCount?.official),
    cardCountTotal: positive(en?.cardCount?.total) ?? positive(es?.cardCount?.total) ?? positive(home.brief?.cardCount?.total),
  }
}

function logoPair(esLogo: string | null, enLogo: string | null): { primary: string | null; fallback: string | null } {
  if (esLogo && enLogo && esLogo !== enLogo) return { primary: esLogo, fallback: enLogo }
  return { primary: esLogo ?? enLogo, fallback: null }
}

function synthesizedLogo(lang: 'en' | 'es', serieId: string, setId: string): string | null {
  if (!serieId || serieId === 'misc') return null
  return `https://assets.tcgdex.net/${lang}/${serieId}/${setId}/logo`
}

function guessSerie(setId: string): string | null {
  const id = setId.toLowerCase()
  if (id.startsWith('30th') || id.startsWith('me')) return 'me'
  const prefixes = ['swsh', 'hgss', 'ecard', 'tcgp', 'svp', 'sv', 'sm', 'xy', 'bw', 'dp', 'pl', 'pop', 'neo', 'base', 'col', 'gym']
  return prefixes.find((prefix) => id.startsWith(prefix)) ?? null
}

function attachEnglishImage(card: SetCard, serieId: string, setId: string) {
  const english = englishCardImage(card.imageUrl, serieId, setId, card.localId)
  if (!english || english === card.imageUrl) return
  if (!card.imageUrl) {
    card.imageUrl = english
    return
  }
  card.imageFallbackUrl = card.imageFallbackUrl && card.imageFallbackUrl !== card.imageUrl ? card.imageFallbackUrl : english
}

function englishCardImage(image: string | null, serieId: string, setId: string, localId: string): string | null {
  if (image) {
    const swapped = image.replace(/:\/\/assets\.tcgdex\.net\/(?:es-mx|es)\//, '://assets.tcgdex.net/en/')
    if (swapped !== image) return swapped
    return null
  }
  if (!serieId || !localId) return null
  return `https://assets.tcgdex.net/en/${serieId}/${setId}/${localId}/low.webp`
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
) {
  const id = row.id?.trim()
  if (!id) return
  const localId = clean(row.localId) || (id.includes('-') ? id.slice(id.lastIndexOf('-') + 1) : id)
  const name = clean(row.name) || id
  const image = cardAsset(row.image)
  const current = byId.get(id)
  if (!current) {
    byId.set(id, {
      id,
      localId,
      name,
      nameEn: lang === 'en' ? name : name,
      numberLabel: total ? `${stripNumber(localId)}/${total}` : stripNumber(localId),
      imageUrl: image,
      imageFallbackUrl: null,
    })
    return
  }
  if (lang === 'es') {
    current.name = name
    if (image && image !== current.imageUrl) {
      current.imageFallbackUrl = current.imageFallbackUrl ?? current.imageUrl
      current.imageUrl = image
    }
  } else {
    current.nameEn = name
    current.imageFallbackUrl = image
  }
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

function cardAsset(base: string | null | undefined): string | null {
  const trimmed = asset(base)
  if (!trimmed) return null
  if (/\.(webp|png|jpe?g)$/i.test(trimmed)) return trimmed
  return `${trimmed}/low.webp`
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
  const response = await fetch(url)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`TCGdex respondió ${response.status}`)
  return (await response.json()) as T
}

function readStored(): StoredCatalog | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredCatalog
    if (!Array.isArray(parsed.series) || !Number.isFinite(parsed.savedAt)) return null
    if (Date.now() - parsed.savedAt >= TTL_MS) return null
    return parsed
  } catch {
    return null
  }
}

function writeStored(value: StoredCatalog) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // El explorador sigue en memoria si el navegador bloquea el almacenamiento.
  }
}
