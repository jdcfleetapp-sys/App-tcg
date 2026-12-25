// Este script corre en Node (tsx / GitHub Actions). Ni él ni lo que importa pueden llegar a
// `src/lib/supabase.ts`, el cliente del navegador: `npm run check:scripts` lo comprueba en cada build.
// Usa SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY. Con `--dry-run` calcula todo y no guarda nada.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { calculateCardPrices } from '../src/engine/priceEngine'
import { assessSnapshot, withRetry } from './snapshotHealth'
import {
  matchGroups,
  matchImageGroup,
  variantsFromCatalogs,
  type GroupCatalog,
  type TcgcsvGroup,
  type TcgcsvPrice,
  type TcgcsvProduct,
} from '../supabase/functions/tcgcsv-prices/match'

const POKEMON_CATEGORY = 3
const POKEMON_JP_CATEGORY = 85
const UPSERT_BATCH = 500
const SET_PAUSE_MS = 300
const PAGE_SIZE = 1000
/** Una fuente que no contesta no debe dejar colgado el trabajo diario. */
const FETCH_TIMEOUT_MS = 30_000
const DRY_RUN = process.argv.includes('--dry-run')
const TCGCSV_HEADERS = {
  accept: 'application/json',
  'user-agent': 'app-tcg/0.1',
}

type ActiveCard = {
  cardId: string
  setId: string
  localId: string
  nameEn: string
  rarity: string
  cmEur: number | null
}

type HistoryRow = {
  card_id: string
  variant: string
  base_en_mxn: number
  latam_mxn: number
  recorded_at: string
}

type CacheRow = {
  card_id: string
  name_en: string | null
  local_id: string | null
  rarity: string | null
  cm_eur: number | null
}

type IdRow = { card_id: string }

const NORMAL_PREFERENCE = [
  'normal',
  'unlimited',
  'holofoil',
  'unlimitedHolofoil',
  'shadowlessHolofoil',
  'reverse-holofoil',
]

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim() ?? ''
  if (!value) throw new Error(`Falta ${name}.`)
  return value
}

/** El cliente ya agrega /rest/v1. Si el secret lo trae, PostgREST responde PGRST125. */
function supabaseProjectUrl(raw: string): string {
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '')
  const url = trimmed.replace(/\/rest\/v1$/i, '')
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new Error('SUPABASE_URL no es una URL válida.')
  }
  if (parsed.protocol !== 'https:') throw new Error('SUPABASE_URL tiene que empezar con https://.')
  return parsed.origin
}

function mexicoToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function catalogCardId(cardId: string): string {
  return cardId.startsWith('ja:') ? cardId.slice(3) : cardId
}

function setIdFromCard(cardId: string): string {
  const raw = catalogCardId(cardId)
  const dash = raw.lastIndexOf('-')
  return dash > 0 ? raw.slice(0, dash) : raw
}

function localIdFromCard(cardId: string, localId: string | null): string {
  const stored = localId?.trim() ?? ''
  if (stored) return stored
  const raw = catalogCardId(cardId)
  const dash = raw.lastIndexOf('-')
  return dash > 0 ? raw.slice(dash + 1) : raw
}

function asNumber(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value) : value
  if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric <= 0) return null
  return numeric
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function fetchJson<T>(url: string, headers?: Record<string, string>): Promise<T> {
  return withRetry(async () => {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!response.ok) throw new Error(`${response.status} ${url}`)
    return (await response.json()) as T
  })
}

async function loadFx(): Promise<{ usdToMxn: number; eurToMxn: number }> {
  const [usd, eur] = await Promise.all([
    fetchJson<{ rates?: Record<string, number> }>('https://open.er-api.com/v6/latest/USD'),
    fetchJson<{ rates?: Record<string, number> }>('https://open.er-api.com/v6/latest/EUR'),
  ])
  const usdToMxn = asNumber(usd.rates?.MXN)
  const eurToMxn = asNumber(eur.rates?.MXN)
  if (usdToMxn == null || eurToMxn == null) throw new Error('No pude leer el tipo de cambio USD/EUR a MXN.')
  return { usdToMxn, eurToMxn }
}

async function readAll<T>(supabase: SupabaseClient, table: string, columns: string): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase.from(table).select(columns).range(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(`${table}: ${error.message}`)
    const page = (data ?? []) as T[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
  }
  return rows
}

async function loadActiveCards(supabase: SupabaseClient): Promise<ActiveCard[]> {
  const [cache, binders, watchlist, listings] = await Promise.all([
    readAll<CacheRow>(supabase, 'card_prices_cache', 'card_id, name_en, local_id, rarity, cm_eur'),
    readAll<IdRow>(supabase, 'binder_cards', 'card_id'),
    readAll<IdRow>(supabase, 'user_watchlist', 'card_id'),
    readAll<IdRow>(supabase, 'market_listings', 'card_id'),
  ])

  const byId = new Map<string, ActiveCard>()
  for (const row of cache) {
    const cardId = row.card_id?.trim()
    if (!cardId) continue
    byId.set(cardId, {
      cardId,
      setId: setIdFromCard(cardId),
      localId: localIdFromCard(cardId, row.local_id),
      nameEn: row.name_en?.trim() ?? '',
      rarity: row.rarity?.trim() ?? '',
      cmEur: asNumber(row.cm_eur),
    })
  }

  for (const row of [...binders, ...watchlist, ...listings]) {
    const cardId = row.card_id?.trim()
    if (!cardId || byId.has(cardId)) continue
    byId.set(cardId, {
      cardId,
      setId: setIdFromCard(cardId),
      localId: localIdFromCard(cardId, null),
      nameEn: '',
      rarity: '',
      cmEur: null,
    })
  }

  const missing = [...byId.values()].filter((card) => !card.nameEn)
  for (const card of missing) {
    try {
      const japanese = card.cardId.startsWith('ja:')
      const detail = await fetchJson<{ name?: string; localId?: string; rarity?: string }>(
        `https://api.tcgdex.net/v2/${japanese ? 'ja' : 'en'}/cards/${encodeURIComponent(catalogCardId(card.cardId))}`,
      )
      card.nameEn = detail.name?.trim() ?? ''
      card.localId = detail.localId?.trim() || card.localId
      card.rarity = detail.rarity?.trim() || card.rarity
    } catch {
      // Sin nombre en inglés no se puede igualar el producto de TCGCSV.
    }
  }

  return [...byId.values()].filter((card) => card.setId && card.localId && card.nameEn)
}

async function loadGroups(supabase: SupabaseClient, categoryId = POKEMON_CATEGORY): Promise<TcgcsvGroup[]> {
  const { data } = await supabase
    .from('tcgcsv_groups_cache')
    .select('groups, fetched_at')
    .eq('category_id', categoryId)
    .maybeSingle()
  const fetchedAt = typeof data?.fetched_at === 'string' ? Date.parse(data.fetched_at) : Number.NaN
  const cached = Array.isArray(data?.groups) ? data.groups : []
  if (cached.length > 0 && Number.isFinite(fetchedAt) && Date.now() - fetchedAt < 7 * 24 * 60 * 60 * 1000) {
    return cached.flatMap((row) => {
      if (!row || typeof row !== 'object') return []
      const group = row as { groupId?: unknown; name?: unknown; abbreviation?: unknown }
      if (typeof group.groupId !== 'number' || typeof group.name !== 'string') return []
      return [{
        groupId: group.groupId,
        name: group.name,
        abbreviation: typeof group.abbreviation === 'string' ? group.abbreviation : '',
      }]
    })
  }

  const body = await fetchJson<{ results?: TcgcsvGroup[] }>(
    `https://tcgcsv.com/tcgplayer/${categoryId}/groups`,
    TCGCSV_HEADERS,
  )
  return (body.results ?? []).filter((group) => typeof group.groupId === 'number' && Boolean(group.name?.trim()))
}

async function setNameEn(setId: string, japanese = false): Promise<string> {
  const detail = await fetchJson<{ name?: string }>(
    `https://api.tcgdex.net/v2/${japanese ? 'ja' : 'en'}/sets/${encodeURIComponent(setId)}`,
  )
  return detail.name?.trim() ?? ''
}

async function loadCatalog(group: TcgcsvGroup, categoryId = POKEMON_CATEGORY): Promise<GroupCatalog> {
  const [productsBody, pricesBody] = await Promise.all([
    fetchJson<{ results?: TcgcsvProduct[] }>(
      `https://tcgcsv.com/tcgplayer/${categoryId}/${group.groupId}/products`,
      TCGCSV_HEADERS,
    ),
    fetchJson<{ results?: TcgcsvPrice[] }>(
      `https://tcgcsv.com/tcgplayer/${categoryId}/${group.groupId}/prices`,
      TCGCSV_HEADERS,
    ),
  ])
  return { group, products: productsBody.results ?? [], prices: pricesBody.results ?? [] }
}

function quoteRow(
  card: ActiveCard,
  variant: string,
  marketUsd: number,
  fx: { usdToMxn: number; eurToMxn: number },
  recordedAt: string,
): HistoryRow | null {
  const quote = calculateCardPrices({
    tcgUsd: marketUsd,
    marketUsd,
    cmEur: card.cmEur,
    usdToMxn: fx.usdToMxn,
    eurToMxn: fx.eurToMxn,
    rarity: card.rarity,
    condition: 'NM',
    language: 'EN',
  })
  if (quote.baseEnMxn == null || quote.latamMxn == null) return null
  return {
    card_id: card.cardId,
    variant,
    base_en_mxn: quote.baseEnMxn,
    latam_mxn: quote.latamMxn,
    recorded_at: recordedAt,
  }
}

function preferredNormal(rows: HistoryRow[]): HistoryRow | null {
  for (const key of NORMAL_PREFERENCE) {
    const hit = rows.find((row) => row.variant === key)
    if (hit) return hit
  }
  return rows[0] ?? null
}

async function upsertHistory(supabase: SupabaseClient, rows: HistoryRow[]): Promise<number> {
  if (DRY_RUN) return rows.length
  let written = 0
  for (let index = 0; index < rows.length; index += UPSERT_BATCH) {
    const batch = rows.slice(index, index + UPSERT_BATCH)
    await withRetry(async () => {
      const { error } = await supabase.from('card_price_history').upsert(batch, {
        onConflict: 'card_id,variant,recorded_at',
      })
      if (error) throw new Error(error.message)
    })
    written += batch.length
  }
  return written
}

const REFERENCE_DAYS = 7

/** Filas de un día que solo escribe este trabajo: la app guarda siempre la variante `normal`. */
async function countDay(supabase: SupabaseClient, day: string): Promise<number> {
  return withRetry(async () => {
    const { count, error } = await supabase
      .from('card_price_history')
      .select('card_id', { count: 'exact', head: true })
      .eq('recorded_at', day)
      .neq('variant', 'normal')
    if (error || count == null) throw new Error(`card_price_history: ${error?.message || 'sin conteo'}`)
    return count
  })
}

function dayBefore(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** Falla el trabajo y deja el motivo como anotación en GitHub Actions. */
function alertFailure(message: string) {
  console.error(process.env.GITHUB_ACTIONS ? `::error title=Snapshot de precios::${message.replace(/\r?\n/g, ' ')}` : message)
  process.exitCode = 1
}

async function main() {
  const started = Date.now()
  const projectUrl = supabaseProjectUrl(requiredEnv('SUPABASE_URL'))
  console.log(`Supabase: ${new URL(projectUrl).host}`)
  const supabase = createClient(projectUrl, requiredEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
    },
  })
  const recordedAt = mexicoToday()
  const fx = await loadFx()
  const cards = await loadActiveCards(supabase)
  const groups = await loadGroups(supabase, POKEMON_CATEGORY)
  const jpGroups = await loadGroups(supabase, POKEMON_JP_CATEGORY)

  const bySet = new Map<string, ActiveCard[]>()
  for (const card of cards) {
    const key = `${card.cardId.startsWith('ja:') ? 'jp' : 'western'}:${card.setId}`
    const list = bySet.get(key) ?? []
    list.push(card)
    bySet.set(key, list)
  }

  let setsProcessed = 0
  let setsSkipped = 0
  let pricesWritten = 0
  const errors: string[] = []

  for (const [setKey, setCards] of bySet) {
    const japanese = setKey.startsWith('jp:')
    const setId = setKey.slice(setKey.indexOf(':') + 1)
    const categoryId = japanese ? POKEMON_JP_CATEGORY : POKEMON_CATEGORY
    const catalogGroups = japanese ? jpGroups : groups
    try {
      const nameEn = await setNameEn(setId, japanese)
      const matched = matchGroups(setId, nameEn, catalogGroups)
      const fallback = matched.length > 0 ? matched : [matchImageGroup(setId, nameEn, [], catalogGroups)].filter((group) => group != null)
      if (fallback.length === 0) {
        console.log(`${setId}: sin grupo TCGCSV, se omite`)
        setsSkipped += 1
        continue
      }

      const catalogs: GroupCatalog[] = []
      for (const group of fallback) {
        catalogs.push(await loadCatalog(group, categoryId))
        await sleep(SET_PAUSE_MS)
      }

      const rows: HistoryRow[] = []
      for (const card of setCards) {
        const variants = variantsFromCatalogs(card.localId, card.nameEn, catalogs)
        const priced: HistoryRow[] = []
        for (const variant of variants) {
          if (variant.marketUsd == null) continue
          const row = quoteRow(card, variant.key, variant.marketUsd, fx, recordedAt)
          if (row) priced.push(row)
        }
        const normal = preferredNormal(priced)
        if (normal && normal.variant !== 'normal') {
          priced.push({ ...normal, variant: 'normal' })
        }
        rows.push(...priced)
      }

      pricesWritten += await upsertHistory(supabase, rows)
      setsProcessed += 1
      console.log(`${setId}: ${setCards.length} cartas, ${rows.length} precios`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'error desconocido'
      errors.push(`${setId}: ${message}`)
      console.error(`${setId}: ${message}`)
    }
    await sleep(SET_PAUSE_MS)
  }

  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  console.log('')
  console.log(`Fecha: ${recordedAt}`)
  console.log(`Sets procesados: ${setsProcessed}/${bySet.size}`)
  console.log(`Sets omitidos sin grupo TCGCSV: ${setsSkipped}`)
  console.log(`${DRY_RUN ? 'Precios calculados sin guardar' : 'Precios guardados/actualizados'}: ${pricesWritten}`)
  console.log(`Errores: ${errors.length}`)
  for (const error of errors) console.log(`- ${error}`)
  console.log(`Tiempo total: ${seconds}s`)
  if (errors.length > 0) alertFailure(`${errors.length} de ${bySet.size} sets fallaron: ${errors.slice(0, 5).join('; ')}`)
  if (DRY_RUN) return

  const recent = await Promise.all(Array.from({ length: REFERENCE_DAYS }, (_, index) => countDay(supabase, dayBefore(recordedAt, index + 1))))
  const health = assessSnapshot(await countDay(supabase, recordedAt), recent)
  if (health.ok) console.log(health.message)
  else alertFailure(health.message)
}

main().catch((error: unknown) => {
  alertFailure(error instanceof Error ? error.message : 'No pude guardar el snapshot.')
})
