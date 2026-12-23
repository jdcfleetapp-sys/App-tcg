/**
 * Tipos y conversiones de moneda sin red, almacenamiento ni cliente de Supabase.
 * Los usa `priceEngine`, que también corre en Node (`scripts/daily-price-snapshot.ts`).
 */
import type { DisplayCurrency } from '../engine/priceEngine.ts'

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

export function isDisplayCurrency(value: unknown): value is DisplayCurrency {
  return typeof value === 'string' && (DISPLAY_CURRENCIES as readonly string[]).includes(value)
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
