const BUDGET_BYTES = 2 * 1024 * 1024

const PROTECTED_KEYS = new Set([
  'app-tcg.activeBinderId',
  'app-tcg.theme',
  'app-tcg.preferences',
  'app-tcg.country',
  'app-tcg.scanMode.v1',
  'app-tcg.trade.v1',
  'app-tcg.trade-drafts.v1',
  'app-tcg.recentSearches.v1',
  'app-tcg.fx.v1',
  'app-tcg.dataOwner',
  // Notas que aún no pasan a la cuenta: no hay otra copia.
  'app-tcg.binderCardNotes.v1',
  'kardexia.cache.version',
])

const HEAVY_PREFIXES = ['app_tcg_', 'app-tcg.sets.', 'app-tcg.variants.']

function local(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function isProtected(key: string): boolean {
  if (PROTECTED_KEYS.has(key)) return true
  return key.startsWith('sb-') || key.includes('auth-token')
}

function isHeavyCache(key: string): boolean {
  if (isProtected(key)) return false
  return HEAVY_PREFIXES.some((prefix) => key.startsWith(prefix))
}

function isQuotaError(reason: unknown): boolean {
  if (!reason || typeof reason !== 'object') return false
  const error = reason as { name?: string; code?: number }
  return error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22
}

function entrySize(key: string, value: string | null): number {
  return (key.length + (value?.length ?? 0)) * 2
}

export function storageBytes(): number {
  const store = local()
  if (!store) return 0
  let total = 0
  try {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index)
      if (!key) continue
      total += entrySize(key, store.getItem(key))
    }
  } catch {
    return total
  }
  return total
}

export function purgeHeavyCaches(): void {
  const store = local()
  if (!store) return
  const doomed: string[] = []
  try {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index)
      if (key && isHeavyCache(key)) doomed.push(key)
    }
    for (const key of doomed) store.removeItem(key)
  } catch {
    // La app sigue aunque el navegador bloquee el almacenamiento.
  }
}

function purgeUntilBudget(): void {
  const store = local()
  if (!store || storageBytes() <= BUDGET_BYTES) return
  purgeHeavyCaches()
  if (storageBytes() <= BUDGET_BYTES) return
  const extras: { key: string; size: number }[] = []
  try {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index)
      if (!key || isProtected(key)) continue
      extras.push({ key, size: entrySize(key, store.getItem(key)) })
    }
    extras.sort((left, right) => right.size - left.size)
    for (const item of extras) {
      if (storageBytes() <= BUDGET_BYTES) break
      store.removeItem(item.key)
    }
  } catch {
    // El arranque no depende de esta limpieza.
  }
}

export function trimStorageIfNeeded(): void {
  if (storageBytes() > BUDGET_BYTES) purgeUntilBudget()
  else purgeHeavyCaches()
}

export function safeGetItem(key: string): string | null {
  const store = local()
  if (!store) return null
  try {
    return store.getItem(key)
  } catch {
    return null
  }
}

export function safeRemoveItem(key: string): void {
  const store = local()
  if (!store) return
  try {
    store.removeItem(key)
  } catch {
    // Quitar una llave no debe romper la pantalla.
  }
}

export function safeSetItem(key: string, value: string): boolean {
  const store = local()
  if (!store) return false
  try {
    store.setItem(key, value)
    return true
  } catch (reason) {
    if (!isQuotaError(reason)) return false
    purgeHeavyCaches()
    try {
      store.setItem(key, value)
      return true
    } catch {
      return false
    }
  }
}
