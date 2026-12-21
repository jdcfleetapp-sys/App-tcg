export type CardCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG'

export type WesternLanguage = 'ES-LATAM' | 'EN'

export type CardLanguage = WesternLanguage | 'JP'

export type DisplayCurrency = 'MXN' | 'USD'

export type PriceConfidence = 'Mercado LATAM' | 'Referencia Híbrida' | 'Estimado ES'

export const DEFAULT_USD_TO_MXN = 20
export const DEFAULT_EUR_TO_MXN = 21.5

export const CONDITION_MULTIPLIER: Record<CardCondition, number> = {
  NM: 1,
  LP: 0.85,
  MP: 0.7,
  HP: 0.5,
  DMG: 0.3,
}

const CASH_SHARE = 0.85
const STORE_SHARE = 1.15

export type PriceEngineInput = {
  tcgUsd: number | null
  /** Market price USD de TCGCSV. Si viene, reemplaza a tcgUsd. */
  marketUsd?: number | null
  cmEur: number | null
  usdToMxn?: number
  eurToMxn?: number
  rarity: string
  condition: CardCondition
  language: CardLanguage
}

export type PriceQuote = {
  baseEnMxn: number | null
  latamMxn: number | null
  confidence: PriceConfidence | null
  intercambio: number | null
  efectivo: number | null
  tienda: number | null
}

const EMPTY_QUOTE: PriceQuote = {
  baseEnMxn: null,
  latamMxn: null,
  confidence: null,
  intercambio: null,
  efectivo: null,
  tienda: null,
}

function usablePrice(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null
  return value
}

function usableRate(value: number | undefined, fallback: number): number {
  if (value == null || !Number.isFinite(value) || value <= 0) return fallback
  return value
}

function foldRarity(rarity: string): string {
  return rarity
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** 0.80 en común/infrecuente. El resto de rarezas usa 0.85. */
export function latamFactorForRarity(rarity: string): number {
  const text = foldRarity(rarity)
  if (!text) return 0.85
  const bulk =
    /^(common|uncommon|comun|infrecuente|poco comun|poco frecuente)$/.test(text) ||
    (/\b(uncommon|infrecuente|poco comun|poco frecuente|common|comun)\b/.test(text) &&
      !/\b(rare|rara|raras|ultra|hyper|hiper|illustration|ilustracion|secret|secreta|ace|shiny|full|sir)\b/.test(
        text,
      ))
  return bulk ? 0.8 : 0.85
}

function roundMxn(value: number): number {
  // toFixed evita que 195.5 binario (195.499999…) caiga al entero de abajo.
  return Math.round(Number(value.toFixed(8)))
}

export function calculateCardPrices(input: PriceEngineInput): PriceQuote {
  const marketUsd = usablePrice(input.marketUsd) ?? usablePrice(input.tcgUsd)
  const cmEur = usablePrice(input.cmEur)
  const usdToMxn = usableRate(input.usdToMxn, DEFAULT_USD_TO_MXN)
  const eurToMxn = usableRate(input.eurToMxn, DEFAULT_EUR_TO_MXN)

  if (marketUsd == null && cmEur == null) return { ...EMPTY_QUOTE }

  // EN: market USD × tipo de cambio, directo, para cuadrar con el mercado de TCGplayer.
  const marketMxn = marketUsd == null ? null : marketUsd * usdToMxn
  const cmMxn = cmEur == null ? null : cmEur * eurToMxn
  const baseEnMxn = marketMxn ?? cmMxn

  let latamMxn: number | null
  let confidence: PriceConfidence
  if (marketMxn != null && cmMxn != null) {
    latamMxn = 0.6 * cmMxn + 0.4 * marketMxn
    confidence = 'Referencia Híbrida'
  } else if (marketMxn != null) {
    latamMxn = marketMxn * latamFactorForRarity(input.rarity)
    confidence = 'Estimado ES'
  } else {
    latamMxn = cmMxn
    confidence = 'Estimado ES'
  }

  const selected = input.language === 'ES-LATAM' ? latamMxn : baseEnMxn
  if (selected == null) return { ...EMPTY_QUOTE, baseEnMxn, latamMxn, confidence }

  const adjusted = selected * CONDITION_MULTIPLIER[input.condition]
  return {
    baseEnMxn,
    latamMxn,
    confidence,
    intercambio: roundMxn(adjusted),
    efectivo: roundMxn(adjusted * CASH_SHARE),
    tienda: roundMxn(adjusted * STORE_SHARE),
  }
}

const mxnFormat = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  maximumFractionDigits: 0,
})

const usdFormat = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function amountInCurrency(
  mxn: number | null | undefined,
  currency: DisplayCurrency,
  usdToMxn: number,
): number | null {
  if (mxn == null || !Number.isFinite(mxn)) return null
  if (currency === 'MXN') return mxn
  const rate = usdToMxn > 0 && Number.isFinite(usdToMxn) ? usdToMxn : DEFAULT_USD_TO_MXN
  return Math.round((mxn / rate) * 100) / 100
}

export function presentLevels(
  levels: { intercambio: number | null; efectivo: number | null; tienda: number | null },
  currency: DisplayCurrency,
  usdToMxn: number,
) {
  return {
    intercambio: amountInCurrency(levels.intercambio, currency, usdToMxn),
    efectivo: amountInCurrency(levels.efectivo, currency, usdToMxn),
    tienda: amountInCurrency(levels.tienda, currency, usdToMxn),
  }
}

export function formatDisplayAmount(
  mxn: number | null | undefined,
  currency: DisplayCurrency,
  usdToMxn: number,
): string {
  const amount = amountInCurrency(mxn, currency, usdToMxn)
  if (amount == null) return '—'
  return (currency === 'USD' ? usdFormat : mxnFormat).format(amount)
}
