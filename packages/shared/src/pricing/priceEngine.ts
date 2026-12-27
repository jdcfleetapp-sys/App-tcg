import { formatCurrency, mxnToCurrency, type FxRates } from './currency.ts'

export type CardCondition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG'

export type WesternLanguage = 'ES-LATAM' | 'EN'

export type CardLanguage = WesternLanguage | 'JP'

export type DisplayCurrency = 'MXN' | 'USD' | 'ARS' | 'CLP' | 'COP' | 'PEN'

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

export const CASH_SHARE = 0.85
export const STORE_SHARE = 1.15

/** Límites de ES-LATAM respecto al inglés cuando hay precio de las dos fuentes. */
export const LATAM_FLOOR = 0.55
export const LATAM_CEILING = 0.9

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

function roundCents(value: number): number {
  return Math.round(Number(value.toFixed(8)) * 100) / 100
}

/** Bajo MX$ 20 se conservan centavos para que 100 %, 85 % y 115 % no se aplanen. */
function roundQuote(value: number, keepCents: boolean): number {
  return keepCents ? roundCents(value) : roundMxn(value)
}

function boundLatam(latamMxn: number, usdMxn: number): number {
  return Math.min(Math.max(latamMxn, usdMxn * LATAM_FLOOR), usdMxn * LATAM_CEILING)
}

/**
 * ES-LATAM de un precio ya guardado. Los anteriores al techo y al piso se acotan al leerlos: si no, el historial
 * mostraría una caída que no existió. Con solo EUR los dos precios son iguales y no hay nada que acotar.
 */
export function storedLatamMxn(baseEnMxn: number | null, latamMxn: number | null): number | null {
  if (latamMxn == null || baseEnMxn == null || latamMxn === baseEnMxn) return latamMxn ?? baseEnMxn
  return boundLatam(latamMxn, baseEnMxn)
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
    latamMxn = boundLatam(0.6 * cmMxn + 0.4 * marketMxn, marketMxn)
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
  const keepCents = Math.abs(adjusted) < 20
  return {
    baseEnMxn,
    latamMxn,
    confidence,
    intercambio: roundQuote(adjusted, keepCents),
    efectivo: roundQuote(adjusted * CASH_SHARE, keepCents),
    tienda: roundQuote(adjusted * STORE_SHARE, keepCents),
  }
}

type FxLike = Pick<FxRates, 'usdToMxn' | 'usdRates'>

function asFx(rates: FxLike | number): FxLike {
  if (typeof rates === 'number') {
    const usdToMxn = rates > 0 && Number.isFinite(rates) ? rates : DEFAULT_USD_TO_MXN
    return {
      usdToMxn,
      usdRates: { USD: 1, MXN: usdToMxn, ARS: 1630, CLP: 1010, COP: 3420, PEN: 3.47 },
    }
  }
  return rates
}

export function amountInCurrency(
  mxn: number | null | undefined,
  currency: DisplayCurrency,
  rates: FxLike | number,
): number | null {
  if (mxn == null || !Number.isFinite(mxn)) return null
  return Math.round(mxnToCurrency(mxn, currency, asFx(rates)) * 100) / 100
}

export function presentLevels(
  levels: { intercambio: number | null; efectivo: number | null; tienda: number | null },
  currency: DisplayCurrency,
  rates: FxLike | number,
) {
  return {
    intercambio: amountInCurrency(levels.intercambio, currency, rates),
    efectivo: amountInCurrency(levels.efectivo, currency, rates),
    tienda: amountInCurrency(levels.tienda, currency, rates),
  }
}

export function formatDisplayAmount(
  mxn: number | null | undefined,
  currency: DisplayCurrency,
  rates: FxLike | number,
): string {
  return formatCurrency(mxn, currency, asFx(rates))
}
