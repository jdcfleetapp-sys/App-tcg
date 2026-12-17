import { SET_NAMES_LATAM, resolveSetNames } from '../data/setNamesLatam'

const TTL_MS = 24 * 60 * 60 * 1000
const STORAGE_KEY = 'app-tcg.setExplorer.v2'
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
  cardCount?: { total?: number; official?: number }
  cards?: { id?: string; localId?: string; name?: string; image?: string }[]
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
  misc: 'Otras',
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
  { id: 'otras', label: 'Otras', series: ['mc', 'tk', 'misc'] },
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
  const byId = new Map<string, SetCard>()
  for (const row of english?.cards ?? []) addCard(byId, row, 'en', total)
  for (const row of spanish?.cards ?? []) addCard(byId, row, 'es', total)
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
    fetchJson<RawBrief[]>(`${API}/es/sets`),
    fetchOptional<RawBrief[]>(`${API}/es-mx/sets`),
    fetchJson<RawBrief[]>(`${API}/en/series`),
  ])
  if (!english) throw new Error('No pude consultar las expansiones.')

  const esById = new Map((spanish ?? []).map((set) => [set.id ?? '', set]))
  const mxById = new Map((latam ?? []).map((set) => [set.id ?? '', set]))
  const membership = await serieMembership(seriesEn ?? [])

  const grouped = new Map<string, CatalogSet[]>()
  for (const row of english) {
    const id = row.id?.trim()
    if (!id || isPocket(id, row.logo, row.symbol)) continue
    const es = esById.get(id)
    const mx = mxById.get(id)
    if (isPocket(id, es?.logo, es?.symbol) || isPocket(id, mx?.logo, mx?.symbol)) continue
    const home = membership.get(id) ?? { serieId: 'misc', nameEn: 'Miscellaneous', nameEs: 'Otras', order: 0 }
    if (home.serieId === 'tcgp') continue
    const resolved = resolveSetNames(id, row.name ?? id, es?.name ?? row.name ?? id)
    const dictionary = SET_NAMES_LATAM[id]
    const nameLatam = dictionary ? resolved.primaryLatam : clean(mx?.name) || resolved.primaryLatam
    const searchTerms = unique([...resolved.searchTerms, clean(mx?.name)])
    const set: CatalogSet = {
      id,
      serieId: home.serieId,
      serieNameEn: home.nameEn,
      serieNameLatam: SERIE_LATAM[home.serieId] || home.nameEs || home.nameEn,
      nameLatam,
      nameEn: resolved.nameEn,
      nameSpain: resolved.nameSpain,
      searchTerms,
      logoUrl: asset(mx?.logo || row.logo || es?.logo || null),
      symbolUrl: asset(row.symbol || es?.symbol || mx?.symbol || null),
      releaseDate: clean(row.releaseDate) || clean(es?.releaseDate) || null,
      cardCountOfficial: positive(row.cardCount?.official) ?? positive(es?.cardCount?.official),
      cardCountTotal: positive(row.cardCount?.total) ?? positive(es?.cardCount?.total),
    }
    const bucket = grouped.get(home.serieId) ?? []
    bucket.push(set)
    grouped.set(home.serieId, bucket)
  }

  return [...grouped.entries()]
    .map(([id, sets]) => ({
      id,
      nameLatam: SERIE_LATAM[id] || sets[0]?.serieNameLatam || id,
      nameEn: sets[0]?.serieNameEn || id,
      sets: sets.sort((a, b) => (membership.get(b.id)?.order ?? 0) - (membership.get(a.id)?.order ?? 0)),
    }))
    .sort((a, b) => (SERIE_RANK[a.id] ?? 40) - (SERIE_RANK[b.id] ?? 40))
}

async function serieMembership(series: RawBrief[]): Promise<Map<string, { serieId: string; nameEn: string; nameEs: string; order: number }>> {
  const map = new Map<string, { serieId: string; nameEn: string; nameEs: string; order: number }>()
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
            map.set(setId, { serieId: id, nameEn, nameEs, order: index })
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
