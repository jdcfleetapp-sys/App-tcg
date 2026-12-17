import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import {
  matchGroups,
  variantsFromCatalogs,
  type GroupCatalog,
  type TcgcsvGroup,
  type TcgcsvPrice,
  type TcgcsvProduct,
} from './match.ts'

const POKEMON_CATEGORY = 3
const GROUPS_TTL_MS = 7 * 24 * 60 * 60 * 1000
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000
const CATALOG_LIMIT = 12

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type GroupsCache = { savedAt: number; groups: TcgcsvGroup[] }
type CatalogCache = { savedAt: number; products: TcgcsvProduct[]; prices: TcgcsvPrice[] }

let groupsMemory: GroupsCache | null = null
const catalogMemory = new Map<number, CatalogCache>()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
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
  const row = value as { groupId?: unknown; name?: unknown }
  return typeof row.groupId === 'number' && Number.isFinite(row.groupId) && typeof row.name === 'string' && row.name.trim().length > 0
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

async function readStoredGroups(): Promise<TcgcsvGroup[] | null> {
  const service = serviceConfig()
  if (!service) return null
  try {
    const response = await fetch(
      `${service.url}/rest/v1/tcgcsv_groups_cache?category_id=eq.${POKEMON_CATEGORY}&select=groups,fetched_at`,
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
    return groups.length > 0 ? groups : null
  } catch {
    return null
  }
}

async function writeStoredGroups(groups: TcgcsvGroup[]): Promise<void> {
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
        category_id: POKEMON_CATEGORY,
        groups: groups.map((group) => ({ groupId: group.groupId, name: group.name })),
        fetched_at: new Date().toISOString(),
      }),
    })
  } catch {
    // La copia en memoria alcanza si la tabla todavía no existe.
  }
}

async function loadGroups(): Promise<TcgcsvGroup[]> {
  if (groupsMemory && Date.now() - groupsMemory.savedAt < GROUPS_TTL_MS) return groupsMemory.groups

  const stored = await readStoredGroups()
  if (stored) {
    groupsMemory = { savedAt: Date.now(), groups: stored }
    return stored
  }

  const body = await fetchTcgcsv<{ results?: TcgcsvGroup[] }>(`/tcgplayer/${POKEMON_CATEGORY}/groups`)
  const groups = (body.results ?? []).filter(isGroup)
  if (groups.length === 0) throw new Error('tcgcsv groups empty')
  groupsMemory = { savedAt: Date.now(), groups }
  await writeStoredGroups(groups)
  return groups
}

function rememberCatalog(groupId: number, products: TcgcsvProduct[], prices: TcgcsvPrice[]) {
  catalogMemory.set(groupId, { savedAt: Date.now(), products, prices })
  if (catalogMemory.size <= CATALOG_LIMIT) return
  const oldest = [...catalogMemory.entries()].sort((a, b) => a[1].savedAt - b[1].savedAt)[0]
  if (oldest) catalogMemory.delete(oldest[0])
}

async function loadCatalog(group: TcgcsvGroup): Promise<GroupCatalog> {
  const cached = catalogMemory.get(group.groupId)
  if (cached && Date.now() - cached.savedAt < CATALOG_TTL_MS) {
    return { group, products: cached.products, prices: cached.prices }
  }

  const [productsBody, pricesBody] = await Promise.all([
    fetchTcgcsv<{ results?: TcgcsvProduct[] }>(`/tcgplayer/${POKEMON_CATEGORY}/${group.groupId}/products`),
    fetchTcgcsv<{ results?: TcgcsvPrice[] }>(`/tcgplayer/${POKEMON_CATEGORY}/${group.groupId}/prices`),
  ])
  const products = productsBody.results ?? []
  const prices = pricesBody.results ?? []
  rememberCatalog(group.groupId, products, prices)
  return { group, products, prices }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

  let setId = ''
  let setNameEn = ''
  let localId = ''
  let cardNameEn = ''
  try {
    const body = await req.json()
    setId = clip(body?.setId, 40)
    setNameEn = clip(body?.setNameEn, 160)
    localId = clip(body?.localId, 24)
    cardNameEn = clip(body?.cardNameEn, 160)
  } catch {
    return empty(400)
  }

  if (!setNameEn || !localId || !cardNameEn) return empty()

  try {
    const groups = await loadGroups()
    const matched = matchGroups(setId, setNameEn, groups)
    if (matched.length === 0) return empty()

    const catalogs: GroupCatalog[] = []
    let failed = 0
    for (const group of matched) {
      try {
        catalogs.push(await loadCatalog(group))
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
