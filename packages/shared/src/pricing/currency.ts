/**
 * Tipos y conversiones de moneda sin red, almacenamiento ni cliente de Supabase.
 * Los usa `priceEngine`, que también corre en Node (`scripts/daily-price-snapshot.ts`).
 */
import type { DisplayCurrency } from './priceEngine.ts'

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
  if (currency === 'MXN') return roundCents(amount)
  const usd = currency === 'USD' ? amount : amount / rateOf(rates, currency)
  return roundCents(usd * rateOf(rates, 'MXN'))
}

/** Centavos exactos. Para lo que se guarda o se escribe en un campo; un total se suma sin pasar por aquí. */
export function roundCents(value: number): number {
  // toFixed evita que 1.005 binario (1.00499…) caiga al centavo de abajo.
  return Math.round(Number((value * 100).toFixed(6))) / 100
}

/** El monto tal como se ve: centavos bajo 20, entero desde 20. Para sugerir un precio en un campo. */
export function shownAmount(amount: number): number {
  const cents = roundCents(Math.abs(amount))
  const shown = cents >= 20 ? Math.round(cents) : cents
  return amount < 0 && shown > 0 ? -shown : shown
}

/**
 * Regla única de dinero en precios, totales, variaciones, ejes y etiquetas, en cualquier moneda:
 * menos de 20 lleva dos decimales (`MX$ 1.53`); desde 20, y el cero, van en enteros (`MX$ 1,639`, `MX$ 0`).
 */
function amountText(amount: number): string {
  const shown = shownAmount(Math.abs(amount))
  const digits = shown === 0 || shown >= 20 ? 0 : 2
  return new Intl.NumberFormat('es-MX', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(shown)
}

function withSymbol(amount: number, text: string, currency: DisplayCurrency): string {
  return `${amount < 0 && /[1-9]/.test(text) ? '-' : ''}${SYMBOL[currency]} ${text}`
}

/** Convierte un monto interno en MXN a la moneda activa y lo formatea. El signo va antes del símbolo: `-MX$ 2.95`. */
export function formatCurrency(
  amountMxn: number | null | undefined,
  currency: DisplayCurrency,
  rates: Pick<FxRates, 'usdToMxn' | 'usdRates'>,
): string {
  if (amountMxn == null || !Number.isFinite(amountMxn)) return '—'
  const amount = mxnToCurrency(amountMxn, currency, rates)
  return withSymbol(amount, amountText(amount), currency)
}

/** El mismo formato, con el nombre que usan carpetas, fichas y gráficas. */
export const formatPortfolioAmount = formatCurrency

/**
 * Etiquetas del eje Y de una gráfica, con montos ya en `currency` y la misma regla de centavos que los precios.
 * Desde seis cifras van compactas (`MX$ 125k`, `CO$ 1.2M`). Una etiqueta repetida queda vacía.
 */
export function formatAxisLabels(values: number[], currency: DisplayCurrency): string[] {
  return values.map((value) => withSymbol(value, axisText(value), currency)).map((label, index, all) => (all.indexOf(label) === index ? label : ''))
}

function axisText(amount: number): string {
  const abs = Math.abs(amount)
  const compact = (value: number, digits: number) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: digits }).format(value)
  if (abs >= 1e6) return `${compact(abs / 1e6, abs >= 1e8 ? 0 : 1)}M`
  return abs >= 1e5 ? `${compact(abs / 1e3, 0)}k` : amountText(abs)
}

/** Monto que ya está en pesos y no se convierte, como el precio de una publicación. */
export function formatMxn(amountMxn: number): string {
  return withSymbol(amountMxn, amountText(amountMxn), 'MXN')
}

/** Precio de una publicación, que puede faltar. */
export function formatMarketPrice(amountMxn: number | null | undefined): string {
  if (amountMxn == null || !Number.isFinite(amountMxn)) return 'Sin precio'
  return formatMxn(amountMxn)
}

/** Tipo de cambio, no un precio: siempre dos decimales. */
export function formatRate(rate: number): string {
  return rate.toFixed(2)
}

/** Ganancia o variación: `+MX$ 2.95`, `-MX$ 2.95`, y sin signo si se muestra como cero. */
export function withSign(amountMxn: number, format: (mxn: number) => string): string {
  const text = format(amountMxn)
  return amountMxn > 0 && /[1-9]/.test(text) ? `+${text}` : text
}

/** `+1.9%`, `-1.9%` o `0.0%`. */
export function formatPercent(percent: number): string {
  const text = Math.abs(percent).toFixed(1)
  if (Number(text) === 0) return `${text}%`
  return `${percent > 0 ? '+' : '-'}${text}%`
}
