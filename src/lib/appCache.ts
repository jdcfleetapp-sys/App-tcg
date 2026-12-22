import { purgeHeavyCaches, safeRemoveItem, safeSetItem, trimStorageIfNeeded } from './storage'

export const CATALOG_TTL_MS = 12 * 60 * 60 * 1000

const CACHE_VERSION_KEY = 'kardexia.cache.version'
const CACHE_VERSION = '1'

const OBSOLETE_KEYS = [
  'app_tcg_sets_v1',
  'app_tcg_sets_v2',
  'app_tcg_sets_v3',
  'app_tcg_sets_v4',
  'app_tcg_sets_v5',
  'app_tcg_sets_v6',
  'app_tcg_sets_v7',
]

export const CATALOG_CACHE_KEYS = [
  'app_tcg_sets_v8',
  'app_tcg_set_quotes_v1',
  'app_tcg_tcgcsv_covers_v1',
  'app_tcg_tcgcsv_cards_v2',
  'app-tcg.sets.v1',
  'app-tcg.variants.v1',
  'app-tcg.fx.v1',
  'app-tcg.fx.v2',
] as const

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function purgeObsoleteCaches() {
  const local = storage()
  if (!local) return
  try {
    for (const key of OBSOLETE_KEYS) safeRemoveItem(key)
    const stale: string[] = []
    for (let index = 0; index < local.length; index += 1) {
      const key = local.key(index)
      if (key && /^app_tcg_sets_v[1-7]$/.test(key)) stale.push(key)
    }
    for (const key of stale) safeRemoveItem(key)
    purgeHeavyCaches()
    trimStorageIfNeeded()
    safeSetItem(CACHE_VERSION_KEY, CACHE_VERSION)
  } catch {
    // El arranque sigue aunque el navegador bloquee el almacenamiento.
  }
}

export function clearCatalogCaches() {
  try {
    for (const key of CATALOG_CACHE_KEYS) safeRemoveItem(key)
    purgeHeavyCaches()
    purgeObsoleteCaches()
  } catch {
    // La recarga pide los datos de nuevo aunque no se haya podido borrar el disco.
  }
}
