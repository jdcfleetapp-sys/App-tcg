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
  if (currency === 'MXN') return Math.round(amount * 100) / 100
  const usd = currency === 'USD' ? amount : amount / rateOf(rates, currency)
  return Math.round(usd * rateOf(rates, 'MXN') * 100) / 100
}

function fractionDigits(currency: DisplayCurrency, amount: number): number {
  if (currency === 'USD' || currency === 'PEN') return 2
  if (currency === 'MXN') return Number.isInteger(amount) ? 0 : 2
  // Sin centavos, un cambio real de medio peso se leería como 0.
  return amount !== 0 && Math.abs(amount) < 0.5 ? 2 : 0
}

/** Convierte un monto interno en MXN a la moneda activa y lo formatea. El signo va antes del símbolo: `-MX$ 2.95`. */
export function formatCurrency(
  amountMxn: number | null | undefined,
  currency: DisplayCurrency,
  rates: Pick<FxRates, 'usdToMxn' | 'usdRates'>,
): string {
  if (amountMxn == null || !Number.isFinite(amountMxn)) return '—'
  return formatAmount(mxnToCurrency(amountMxn, currency, rates), currency)
}

function formatAmount(amount: number, currency: DisplayCurrency): string {
  const cents = Math.round(Math.abs(amount) * 100) / 100
  const digits = fractionDigits(currency, cents)
  const formatted = new Intl.NumberFormat('es-MX', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents)
  return `${amount < 0 && cents > 0 ? '-' : ''}${SYMBOL[currency]} ${formatted}`
}

/** Regla única de centavos en precios, variaciones, ejes y etiquetas: dos decimales bajo 20, ninguno desde 20. */
function priceDigits(amount: number): 0 | 2 {
  return Math.round(Math.abs(amount) * 100) / 100 >= 20 ? 0 : 2
}

/**
 * Etiquetas del eje Y de una gráfica, con montos ya en `currency` y la misma regla de centavos que los precios.
 * Desde seis cifras van compactas (`MX$ 125k`, `CO$ 1.2M`). Una etiqueta repetida queda vacía.
 */
export function formatAxisLabels(values: number[], currency: DisplayCurrency): string[] {
  return values.map((value) => axisLabel(value, currency)).map((label, index, all) => (all.indexOf(label) === index ? label : ''))
}

function axisLabel(amount: number, currency: DisplayCurrency): string {
  const abs = Math.abs(amount)
  const digits = amount === 0 ? 0 : priceDigits(amount)
  const number = (value: number, fraction: number, least = 0) =>
    new Intl.NumberFormat('es-MX', { minimumFractionDigits: least, maximumFractionDigits: fraction }).format(value)
  const text =
    abs >= 1e6 ? `${number(abs / 1e6, abs >= 1e8 ? 0 : 1)}M` : abs >= 1e5 ? `${number(Math.round(abs / 1e3), 0)}k` : number(abs, digits, digits)
  return `${amount < 0 && /[1-9]/.test(text) ? '-' : ''}${SYMBOL[currency]} ${text}`
}

/** Monto que ya está en pesos y no se convierte, como el precio de una publicación. */
export function formatMxn(amount: number): string {
  return formatAmount(amount, 'MXN')
}

/** Precio principal de Mercado: redondea a peso y deja el espacio y las comas (`MX$ 4,900`). */
export function formatMarketPrice(amountMxn: number | null | undefined): string {
  if (amountMxn == null || !Number.isFinite(amountMxn)) return 'Sin precio'
  return formatMxn(Math.round(amountMxn))
}

/**
 * Totales de carpeta, KPIs y precios de carta: sin centavos desde 20 (`MX$ 4,837`);
 * bajo 20 se conservan dos decimales (`MX$ 8.41`, `MX$ 0.81`).
 */
export function formatPortfolioAmount(
  amountMxn: number | null | undefined,
  currency: DisplayCurrency,
  rates: Pick<FxRates, 'usdToMxn' | 'usdRates'>,
): string {
  if (amountMxn == null || !Number.isFinite(amountMxn)) return '—'
  const converted = mxnToCurrency(amountMxn, currency, rates)
  const abs = Math.abs(converted)
  const sign = converted < 0 && abs > 0 ? '-' : ''
  if (priceDigits(abs) === 0) {
    const formatted = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(Math.round(abs))
    return `${sign}${SYMBOL[currency]} ${formatted}`
  }
  const cents = Math.round(abs * 100) / 100
  const formatted = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents)
  return `${converted < 0 && cents > 0 ? '-' : ''}${SYMBOL[currency]} ${formatted}`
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
