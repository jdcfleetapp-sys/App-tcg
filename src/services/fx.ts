import { safeGetItem, safeSetItem } from '../lib/storage'
import { fetchWithTimeout } from '../lib/fetchWithTimeout'
import { dedupe } from '../lib/inflight'
import type { DisplayCurrency } from '../engine/priceEngine'

export const FX_TTL_MS = 24 * 60 * 60 * 1000

export const DISPLAY_CURRENCIES = ['MXN', 'USD', 'ARS', 'CLP', 'COP', 'PEN'] as const satisfies readonly DisplayCurrency[]

export type UsdRates = Record<DisplayCurrency, number>

export const FX_FALLBACK_RATES: UsdRates = {
  USD: 1,
  MXN: 20,
  ARS: 1630,
  CLP: 1010,
  COP: 3420,
  PEN: 3.47,
}

export const FX_FALLBACK = {
  usdToMxn: FX_FALLBACK_RATES.MXN,
  eurToMxn: 21.5,
  usdRates: FX_FALLBACK_RATES,
}

const STORAGE_KEY = 'app-tcg.fx.v2'
const USD_URL = 'https://open.er-api.com/v6/latest/USD'
const EUR_URL = 'https://open.er-api.com/v6/latest/EUR'

const SYMBOL: Record<DisplayCurrency, string> = {
  MXN: 'MX$',
  USD: 'US$',
  ARS: 'AR$',
  CLP: 'CL$',
  COP: 'CO$',
  PEN: 'S/',
}

export type FxRates = {
  usdToMxn: number
  eurToMxn: number
  usdRates: UsdRates
  source: 'live' | 'cache' | 'fallback'
}

type StoredFx = {
  usdToMxn: number
  eurToMxn: number
  usdRates: UsdRates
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

export function isDisplayCurrency(value: unknown): value is DisplayCurrency {
  return typeof value === 'string' && (DISPLAY_CURRENCIES as readonly string[]).includes(value)
}

function readUsdRates(value: unknown): UsdRates | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const next = { ...FX_FALLBACK_RATES }
  for (const currency of DISPLAY_CURRENCIES) {
    const rate = positive(row[currency])
    if (rate == null) return null
    next[currency] = rate
  }
  next.USD = 1
  return next
}

function readStorage(): StoredFx | null {
  try {
    const raw = safeGetItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredFx
    const usdRates = readUsdRates(parsed.usdRates)
    if (!usdRates || positive(parsed.usdToMxn) == null || positive(parsed.eurToMxn) == null) return null
    if (!Number.isFinite(parsed.savedAt)) return null
    return { usdToMxn: parsed.usdToMxn, eurToMxn: parsed.eurToMxn, usdRates, savedAt: parsed.savedAt }
  } catch {
    return null
  }
}

function writeStorage(value: StoredFx) {
  safeSetItem(STORAGE_KEY, JSON.stringify(value))
}

function fresh(value: StoredFx | null): value is StoredFx {
  return value != null && Date.now() - value.savedAt < FX_TTL_MS
}

function asRates(value: StoredFx, source: FxRates['source']): FxRates {
  return { usdToMxn: value.usdToMxn, eurToMxn: value.eurToMxn, usdRates: value.usdRates, source }
}

function rateOf(rates: Pick<FxRates, 'usdToMxn' | 'usdRates'> | null | undefined, currency: DisplayCurrency): number {
  if (currency === 'USD') return 1
  const live = rates?.usdRates?.[currency]
  if (live != null && Number.isFinite(live) && live > 0) return live
  if (currency === 'MXN' && rates?.usdToMxn && rates.usdToMxn > 0) return rates.usdToMxn
  return FX_FALLBACK_RATES[currency]
}

export function mxnToCurrency(
  mxn: number,
  currency: DisplayCurrency,
  rates: Pick<FxRates, 'usdToMxn' | 'usdRates'>,
): number {
  const usdToMxn = rateOf(rates, 'MXN')
  const usd = mxn / usdToMxn
  if (currency === 'USD') return usd
  return usd * rateOf(rates, currency)
}

export function currencyToMxn(
  amount: number,
  currency: DisplayCurrency,
  rates: Pick<FxRates, 'usdToMxn' | 'usdRates'>,
): number {
  if (currency === 'MXN') return Math.round(amount * 100) / 100
  const usd = currency === 'USD' ? amount : amount / rateOf(rates, currency)
  return Math.round(usd * rateOf(rates, 'MXN') * 100) / 100
}

function fractionDigits(currency: DisplayCurrency, amount: number): number {
  if (currency === 'USD' || currency === 'PEN') return 2
  if (currency === 'MXN' && !Number.isInteger(amount)) return 2
  return 0
}

function roundForCurrency(amount: number, currency: DisplayCurrency): number {
  const digits = currency === 'USD' || currency === 'PEN' ? 2 : currency === 'MXN' && !Number.isInteger(amount) ? 2 : 0
  const factor = 10 ** digits
  return Math.round(amount * factor) / factor
}

/** Convierte un monto interno en MXN a la moneda activa y lo formatea. */
export function formatCurrency(
  amountMxn: number | null | undefined,
  currency: DisplayCurrency,
  rates: Pick<FxRates, 'usdToMxn' | 'usdRates'>,
): string {
  if (amountMxn == null || !Number.isFinite(amountMxn)) return '—'
  const converted = roundForCurrency(mxnToCurrency(amountMxn, currency, rates), currency)
  const digits = fractionDigits(currency, converted)
  const formatted = new Intl.NumberFormat('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(converted)
  return `${SYMBOL[currency]} ${formatted}`
}

async function readRates(url: string): Promise<Record<string, number>> {
  const response = await fetchWithTimeout(url)
  if (!response.ok) throw new Error(`Tipo de cambio respondió ${response.status}`)
  const body = (await response.json()) as RatesResponse
  if (body.result !== 'success' || !body.rates) {
    throw new Error('Tipo de cambio sin tasas')
  }
  return body.rates
}

function pickUsdRates(usdRates: Record<string, number>): UsdRates {
  const next = { ...FX_FALLBACK_RATES }
  for (const currency of DISPLAY_CURRENCIES) {
    if (currency === 'USD') continue
    const rate = positive(usdRates[currency])
    if (rate == null) throw new Error(`La respuesta USD no trae ${currency}`)
    next[currency] = rate
  }
  next.USD = 1
  return next
}

async function fetchLive(): Promise<Pick<StoredFx, 'usdToMxn' | 'eurToMxn' | 'usdRates'>> {
  const usdRatesRaw = await readRates(USD_URL)
  const usdRates = pickUsdRates(usdRatesRaw)
  const usdToMxn = usdRates.MXN

  const eurPerUsd = positive(usdRatesRaw.EUR)
  let eurToMxn = eurPerUsd == null ? null : usdToMxn / eurPerUsd
  if (eurToMxn == null) {
    const eurRates = await readRates(EUR_URL)
    eurToMxn = positive(eurRates.MXN)
  }
  if (eurToMxn == null) throw new Error('No pude derivar EUR/MXN')

  return { usdToMxn, eurToMxn, usdRates }
}

async function refreshFx(): Promise<FxRates> {
  return dedupe('fx', async () => {
    try {
      const live = await fetchLive()
      memory = { ...live, savedAt: Date.now() }
      writeStorage(memory)
      return { ...live, source: 'live' }
    } catch {
      const stale = memory ?? readStorage()
      if (stale) return asRates(stale, 'cache')
      return { ...FX_FALLBACK, source: 'fallback' }
    }
  })
}

export function peekFxRates(): FxRates {
  const stored = memory ?? readStorage()
  if (stored) {
    memory = stored
    return asRates(stored, 'cache')
  }
  return { ...FX_FALLBACK, source: 'fallback' }
}

export async function getFxRates(): Promise<FxRates> {
  if (fresh(memory)) return asRates(memory, 'cache')

  const stored = memory ?? readStorage()
  if (fresh(stored)) {
    memory = stored
    return asRates(stored, 'cache')
  }
  if (stored) {
    memory = stored
    void refreshFx()
    return asRates(stored, 'cache')
  }

  return refreshFx()
}
