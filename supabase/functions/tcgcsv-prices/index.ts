import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import {
  marketImages,
  matchGroups,
  matchImageGroup,
  matchMediaGroup,
  mediaFromProducts,
  pickSetCover,
  setQuotes,
  variantsFromCatalogs,
  type GroupCatalog,
  type TcgcsvGroup,
  type TcgcsvPrice,
  type TcgcsvProduct,
} from './match.ts'

const POKEMON_CATEGORY = 3
const POKEMON_JP_CATEGORY = 85
const GROUPS_TTL_MS = 7 * 24 * 60 * 60 * 1000
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000
const CATALOG_LIMIT = 12

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type GroupsCache = { savedAt: number; groups: TcgcsvGroup[] }
type CatalogCache = { savedAt: number; products: TcgcsvProduct[]; prices: TcgcsvPrice[]; pricesLoaded: boolean }

const groupsMemory = new Map<number, GroupsCache>()
const catalogMemory = new Map<string, CatalogCache>()

function catalogKey(categoryId: number, groupId: number): string {
  return `${categoryId}:${groupId}`
}

function wantsJapaneseMarket(body: { market?: unknown; lang?: unknown } | null): boolean {
  const market = typeof body?.market === 'string' ? body.market.trim().toLowerCase() : ''
  const lang = typeof body?.lang === 'string' ? body.lang.trim().toLowerCase() : ''
  return market === 'jp' || lang === 'ja' || lang === 'jp'
}

function categoryFor(japanese: boolean): number {
  return japanese ? POKEMON_JP_CATEGORY : POKEMON_CATEGORY
}

function json(body: unknown, status = 200, cache = false): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json',
      ...(cache ? { 'Cache-Control': 'public, max-age=86400' } : {}),
    },
  })
}

function empty(status = 200): Response {
  return json({ variants: [], source: 'tcgcsv' }, status)
}

function clip(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed
}

function isGroup(value: unknown): value is TcgcsvGroup {
  if (!value || typeof value !== 'object') return false
  const row = value as { groupId?: unknown; name?: unknown; abbreviation?: unknown }
  if (!(typeof row.groupId === 'number' && Number.isFinite(row.groupId) && typeof row.name === 'string' && row.name.trim().length > 0)) {
    return false
  }
  return row.abbreviation == null || typeof row.abbreviation === 'string'
}

async function fetchTcgcsv<T>(path: string): Promise<T> {
  const response = await fetch(`https://tcgcsv.com${path}`, {
    headers: {
      accept: 'application/json',
      'user-agent': 'app-tcg/0.1',
    },
  })
  if (!response.ok) throw new Error(`tcgcsv ${response.status} ${path}`)
  return (await response.json()) as T
}

function serviceConfig(): { url: string; key: string } | null {
  const url = Deno.env.get('SUPABASE_URL')?.replace(/\/$/, '')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim()
  if (!url || !key) return null
  return { url, key }
}

async function readStoredGroups(categoryId: number): Promise<TcgcsvGroup[] | null> {
  const service = serviceConfig()
  if (!service) return null
  try {
    const response = await fetch(
      `${service.url}/rest/v1/tcgcsv_groups_cache?category_id=eq.${categoryId}&select=groups,fetched_at`,
      {
        headers: {
          apikey: service.key,
          Authorization: `Bearer ${service.key}`,
        },
      },
    )
    if (!response.ok) return null
    const rows = (await response.json()) as { groups?: unknown; fetched_at?: unknown }[]
    const row = rows[0]
    if (!row || typeof row.fetched_at !== 'string' || !Array.isArray(row.groups)) return null
    const fetchedAt = Date.parse(row.fetched_at)
    if (!Number.isFinite(fetchedAt) || Date.now() - fetchedAt >= GROUPS_TTL_MS) return null
    const groups = row.groups.filter(isGroup)
    if (groups.length === 0) return null
    if (groups.some((group) => !group.abbreviation)) return null
    return groups
  } catch {
    return null
  }
}

async function writeStoredGroups(categoryId: number, groups: TcgcsvGroup[]): Promise<void> {
  const service = serviceConfig()
  if (!service) return
  try {
    await fetch(`${service.url}/rest/v1/tcgcsv_groups_cache?on_conflict=category_id`, {
      method: 'POST',
      headers: {
        apikey: service.key,
        Authorization: `Bearer ${service.key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        category_id: categoryId,
        groups: groups.map((group) => ({
          groupId: group.groupId,
          name: group.name,
          abbreviation: group.abbreviation ?? '',
        })),
        fetched_at: new Date().toISOString(),
      }),
    })
  } catch {
    // La copia en memoria alcanza si la tabla todavía no existe.
  }
}

async function loadGroups(categoryId: number): Promise<TcgcsvGroup[]> {
  const remembered = groupsMemory.get(categoryId)
  if (remembered && Date.now() - remembered.savedAt < GROUPS_TTL_MS) return remembered.groups

  const stored = await readStoredGroups(categoryId)
  if (stored) {
    groupsMemory.set(categoryId, { savedAt: Date.now(), groups: stored })
    return stored
  }

  const body = await fetchTcgcsv<{ results?: TcgcsvGroup[] }>(`/tcgplayer/${categoryId}/groups`)
  const groups = (body.results ?? []).filter(isGroup).map((group) => ({
    groupId: group.groupId,
    name: group.name.trim(),
    abbreviation: group.abbreviation?.trim() ?? '',
  }))
  if (groups.length === 0) throw new Error('tcgcsv groups empty')
  groupsMemory.set(categoryId, { savedAt: Date.now(), groups })
  await writeStoredGroups(categoryId, groups)
  return groups
}

function rememberCatalog(categoryId: number, groupId: number, products: TcgcsvProduct[], prices: TcgcsvPrice[], pricesLoaded: boolean) {
  catalogMemory.set(catalogKey(categoryId, groupId), { savedAt: Date.now(), products, prices, pricesLoaded })
  if (catalogMemory.size <= CATALOG_LIMIT) return
  const oldest = [...catalogMemory.entries()].sort((a, b) => a[1].savedAt - b[1].savedAt)[0]
  if (oldest) catalogMemory.delete(oldest[0])
}

async function loadProducts(categoryId: number, group: TcgcsvGroup): Promise<TcgcsvProduct[]> {
  const cached = catalogMemory.get(catalogKey(categoryId, group.groupId))
  if (cached && Date.now() - cached.savedAt < CATALOG_TTL_MS) return cached.products
  const productsBody = await fetchTcgcsv<{ results?: TcgcsvProduct[] }>(
    `/tcgplayer/${categoryId}/${group.groupId}/products`,
  )
  const products = productsBody.results ?? []
  const prices = cached?.prices ?? []
  rememberCatalog(categoryId, group.groupId, products, prices, cached?.pricesLoaded === true)
  return products
}

async function loadCatalog(categoryId: number, group: TcgcsvGroup): Promise<GroupCatalog> {
  const cached = catalogMemory.get(catalogKey(categoryId, group.groupId))
  if (cached?.pricesLoaded && Date.now() - cached.savedAt < CATALOG_TTL_MS) {
    return { group, products: cached.products, prices: cached.prices }
  }

  const [productsBody, pricesBody] = await Promise.all([
    fetchTcgcsv<{ results?: TcgcsvProduct[] }>(`/tcgplayer/${categoryId}/${group.groupId}/products`),
    fetchTcgcsv<{ results?: TcgcsvPrice[] }>(`/tcgplayer/${categoryId}/${group.groupId}/prices`),
  ])
  const products = productsBody.results ?? []
  const prices = pricesBody.results ?? []
  rememberCatalog(categoryId, group.groupId, products, prices, true)
  return { group, products, prices }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

  let setId = ''
  let setNameEn = ''
  let localId = ''
  let cardNameEn = ''
  let mode = ''
  let setCode = ''
  let needCover = true
  let needCards = true
  let aliases: string[] = []
  let setCodes: string[] = []
  let setNames: string[] = []
  let japanese = false
  try {
    const body = await req.json()
    setId = clip(body?.setId, 40)
    setNameEn = clip(body?.setNameEn, 160)
    localId = clip(body?.localId, 24)
    cardNameEn = clip(body?.cardNameEn, 160)
    mode = clip(body?.mode, 20)
    setCode = clip(body?.setCode, 40)
    japanese = wantsJapaneseMarket(body)
    if (typeof body?.needCover === 'boolean') needCover = body.needCover
    if (typeof body?.needCards === 'boolean') needCards = body.needCards
    aliases = Array.isArray(body?.aliases)
      ? body.aliases.map((value: unknown) => clip(value, 80)).filter((value: string) => value.length > 0).slice(0, 8)
      : []
    setCodes = Array.isArray(body?.setCodes)
      ? body.setCodes.map((value: unknown) => clip(value, 40)).filter((value: string) => value.length > 0).slice(0, 4)
      : []
    setNames = Array.isArray(body?.setNames)
      ? body.setNames.map((value: unknown) => clip(value, 160)).slice(0, 4)
      : []
  } catch {
    return empty(400)
  }

  const categoryId = categoryFor(japanese)

  if (mode === 'set-covers') {
    if (setCodes.length === 0) return json({ covers: {}, source: 'tcgcsv' }, 200, true)
    try {
      const groups = await loadGroups(categoryId)
      const covers: Record<string, string> = {}
      for (const [index, code] of setCodes.entries()) {
        const group = matchMediaGroup(code, setNames[index] ?? '', groups)
        if (!group) continue
        const products = await loadProducts(categoryId, group)
        const cover = pickSetCover(products)
        if (cover) covers[code] = cover
      }
      return json({ covers, source: 'tcgcsv' }, 200, true)
    } catch (error) {
      console.error('tcgcsv-prices set-covers', error instanceof Error ? error.message : 'unknown')
      return json({ covers: {}, source: 'tcgcsv' }, 502)
    }
  }

  const mediaRequest = mode === 'media' || (Boolean(setCode) && !localId && !cardNameEn && mode !== 'images' && mode !== 'quotes' && mode !== 'set-covers')
  if (mediaRequest) {
    const code = setCode || setId
    if (!code && !setNameEn) {
      return json({ coverImageUrl: null, cardImages: { byNumber: {}, byName: {} }, source: 'tcgcsv' }, 200, true)
    }
    try {
      const groups = await loadGroups(categoryId)
      const group = matchMediaGroup(code, setNameEn, groups)
      if (!group) {
        return json({ coverImageUrl: null, cardImages: { byNumber: {}, byName: {} }, source: 'tcgcsv' }, 200, true)
      }
      const products = await loadProducts(categoryId, group)
      const media = mediaFromProducts(products)
      return json(
        {
          coverImageUrl: needCover ? media.coverImageUrl : null,
          cardImages: needCards ? media.cardImages : { byNumber: {}, byName: {} },
          source: 'tcgcsv',
          groupId: group.groupId,
        },
        200,
        true,
      )
    } catch (error) {
      console.error('tcgcsv-prices media', error instanceof Error ? error.message : 'unknown')
      return json({ coverImageUrl: null, cardImages: { byNumber: {}, byName: {} }, source: 'tcgcsv' }, 502)
    }
  }

  if (mode === 'quotes') {
    const code = setId || setCode
    if (!code && !setNameEn) return json({ quotes: [], source: 'tcgcsv' }, 200, true)
    try {
      const groups = await loadGroups(categoryId)
      const siblings = matchGroups(code, setNameEn, groups)
      const group = matchMediaGroup(code, setNameEn, groups) ?? siblings[0]
      if (!group) return json({ quotes: [], source: 'tcgcsv' }, 200, true)
      const catalog = await loadCatalog(categoryId, group)
      const extras: GroupCatalog[] = []
      // Solo Base Set tiene grupo hermano (Shadowless); otro grupo distinto no es de esta expansión.
      if (siblings.some((sibling) => sibling.groupId === group.groupId)) {
        for (const sibling of siblings) {
          if (sibling.groupId !== group.groupId) extras.push(await loadCatalog(categoryId, sibling))
        }
      }
      return json({ quotes: setQuotes(catalog, extras), source: 'tcgcsv', groupId: group.groupId }, 200, true)
    } catch (error) {
      console.error('tcgcsv-prices quotes', error instanceof Error ? error.message : 'unknown')
      return json({ quotes: [], source: 'tcgcsv' }, 502)
    }
  }

  if (mode === 'images') {
    if (!setId && !setNameEn) return json({ images: {}, source: 'tcgcsv' })
    try {
      const groups = await loadGroups(categoryId)
      const group = matchImageGroup(setId, setNameEn, aliases, groups)
      if (!group) return json({ images: {}, source: 'tcgcsv' })
      const catalog = await loadCatalog(categoryId, group)
      const mapped = marketImages(catalog.products)
      return json({ images: mapped.images, names: mapped.names, source: 'tcgcsv', groupId: group.groupId })
    } catch (error) {
      console.error('tcgcsv-prices images', error instanceof Error ? error.message : 'unknown')
      return json({ images: {}, source: 'tcgcsv' }, 502)
    }
  }

  if (!setNameEn || !localId || !cardNameEn) return empty()

  try {
    const groups = await loadGroups(categoryId)
    const matched = matchGroups(setId, setNameEn, groups)
    const fallback = matched.length > 0 ? matched : [matchMediaGroup(setId, setNameEn, groups)].filter((group) => group != null)
    if (fallback.length === 0) return empty()

    const catalogs: GroupCatalog[] = []
    let failed = 0
    for (const group of fallback) {
      try {
        catalogs.push(await loadCatalog(categoryId, group))
      } catch (error) {
        failed += 1
        console.error('tcgcsv-prices catalog', group.groupId, error instanceof Error ? error.message : 'unknown')
      }
    }
    if (catalogs.length === 0 && failed > 0) return empty(502)

    const variants = variantsFromCatalogs(localId, cardNameEn, catalogs)
    return json({ variants, source: 'tcgcsv' })
  } catch (error) {
    console.error('tcgcsv-prices', error instanceof Error ? error.message : 'unknown')
    return empty(502)
  }
})
