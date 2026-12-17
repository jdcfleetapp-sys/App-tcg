export const FX_TTL_MS = 12 * 60 * 60 * 1000
export const FX_FALLBACK = { usdToMxn: 20, eurToMxn: 21.5 }

const STORAGE_KEY = 'app-tcg.fx.v1'
const USD_URL = 'https://open.er-api.com/v6/latest/USD'
const EUR_URL = 'https://open.er-api.com/v6/latest/EUR'

export type FxRates = {
  usdToMxn: number
  eurToMxn: number
  source: 'live' | 'cache' | 'fallback'
}

type StoredFx = {
  usdToMxn: number
  eurToMxn: number
  savedAt: number
}

type RatesResponse = {
  result?: string
  rates?: Record<string, number>
}

let memory: StoredFx | null = null

function positive(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  return value
}

function readStorage(): StoredFx | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredFx
    if (positive(parsed.usdToMxn) == null || positive(parsed.eurToMxn) == null) return null
    if (!Number.isFinite(parsed.savedAt)) return null
    return parsed
  } catch {
    return null
  }
}

function writeStorage(value: StoredFx) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  } catch {
    // El tipo de cambio sigue en memoria si el navegador bloquea el almacenamiento.
  }
}

function fresh(value: StoredFx | null): value is StoredFx {
  return value != null && Date.now() - value.savedAt < FX_TTL_MS
}

async function readRates(url: string): Promise<Record<string, number>> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Tipo de cambio respondió ${response.status}`)
  const body = (await response.json()) as RatesResponse
  if (body.result !== 'success' || !body.rates) {
    throw new Error('Tipo de cambio sin tasas')
  }
  return body.rates
}

async function fetchLive(): Promise<Pick<StoredFx, 'usdToMxn' | 'eurToMxn'>> {
  const usdRates = await readRates(USD_URL)
  const usdToMxn = positive(usdRates.MXN)
  if (usdToMxn == null) throw new Error('La respuesta USD no trae MXN')

  const eurPerUsd = positive(usdRates.EUR)
  let eurToMxn = eurPerUsd == null ? null : usdToMxn / eurPerUsd
  if (eurToMxn == null) {
    const eurRates = await readRates(EUR_URL)
    eurToMxn = positive(eurRates.MXN)
  }
  if (eurToMxn == null) throw new Error('No pude derivar EUR/MXN')

  return { usdToMxn, eurToMxn }
}

export async function getFxRates(): Promise<FxRates> {
  if (fresh(memory)) {
    return { usdToMxn: memory.usdToMxn, eurToMxn: memory.eurToMxn, source: 'cache' }
  }

  const stored = readStorage()
  if (fresh(stored)) {
    memory = stored
    return { usdToMxn: stored.usdToMxn, eurToMxn: stored.eurToMxn, source: 'cache' }
  }

  try {
    const live = await fetchLive()
    memory = { ...live, savedAt: Date.now() }
    writeStorage(memory)
    return { ...live, source: 'live' }
  } catch {
    return { ...FX_FALLBACK, source: 'fallback' }
  }
}
