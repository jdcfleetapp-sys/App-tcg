import { getCardDetail } from '../catalog/tcgdex.ts'
import { supabase } from '../platform/platform.ts'
import { preferredVariant, variantLabel, type CardVariantPrice } from '../pricing/cardVariants.ts'
import type { FxRates } from '../pricing/currency.ts'
import { friendlyError } from '../text/friendlyError.ts'
import type { CardLanguage } from '../pricing/priceEngine.ts'
import { quoteVariant } from '../pricing/quoteVariant.ts'
import type { CardHit } from '../types/cards.ts'
import type { ScanItem, VariantChoice } from '../types/scanBatch.ts'
import { joinSuffix, normalizeScanLanguage, readStamp, type ScanRead } from './matchScan.ts'
import { cleanArtClass, styleOfClass } from './artClass.ts'
import { readPrintedNumber } from './printedNumber.ts'
import { cleanArtStyle, cleanBorder, cleanMechanic } from './traits.ts'

/** Una carta de una foto de página: `box` es `[ymin, xmin, ymax, xmax]` de 0 a 1000, si vino. */
export type PageCard = { read: ScanRead; box: unknown }

export type Quote = { rarity: string; priceMxn: number | null; variants: VariantChoice[]; variant: string }

export function newItemId(): string {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `scan-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function selectedHit(item: ScanItem): CardHit | null {
  return item.candidates.find((hit) => hit.id === item.selectedId) ?? null
}

export function blankItem(id: string, previewUrl: string, language: CardLanguage): ScanItem {
  return {
    id,
    status: 'reading',
    previewUrl,
    message: '',
    read: null,
    candidates: [],
    selectedId: null,
    confidence: 'review',
    priceMxn: null,
    variants: [{ id: 'normal', label: 'Normal', priceMxn: null }],
    language,
    condition: 'NM',
    variant: 'normal',
    quantity: 1,
  }
}

/** Precio de intercambio en NM de cada variante de la carta. */
export async function loadQuote(cardId: string, language: CardLanguage, fx: FxRates): Promise<Quote> {
  const detail = await getCardDetail(cardId)
  const chosen = preferredVariant(detail.variants)
  const price = (variant: CardVariantPrice | null) =>
    quoteVariant(variant, { rarity: detail.rarity, condition: 'NM', language, fx }).intercambio
  const source = detail.variants.length ? detail.variants : [{ id: 'normal', tcgUsd: detail.tcgUsd, cmEur: detail.cmEur }]
  return {
    rarity: detail.rarity,
    priceMxn: price(chosen ?? source[0]),
    variant: chosen?.id ?? 'normal',
    variants: source.map((item) => ({ id: item.id, label: variantLabel(item.id), priceMxn: price(item), tcgUsd: item.tcgUsd, cmEur: item.cmEur })),
  }
}

/** El servidor dijo que ya no quedan lecturas hoy. */
export class ScanQuotaError extends Error {}

/** Fallo de `scan-card` que no deja carta en el lote: red, sesión o tope. */
export class ScanCallError extends Error {
  readonly kind: 'quota' | 'auth' | 'network' | 'other'
  constructor(message: string, kind: 'quota' | 'auth' | 'network' | 'other') {
    super(message)
    this.kind = kind
  }
}

export function dropFailedScan(error: unknown): boolean {
  return error instanceof ScanQuotaError || (error instanceof ScanCallError && (error.kind === 'auth' || error.kind === 'network' || error.kind === 'quota'))
}

function invokeStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null
  const context = (error as { context?: { status?: unknown } }).context
  return typeof context?.status === 'number' ? context.status : null
}

export function classifyInvokeError(error: unknown): 'quota' | 'auth' | 'network' | 'other' {
  if (!error || typeof error !== 'object') return 'network'
  const named = error as { name?: string; context?: { name?: string } }
  if (named.name === 'TimeoutError' || named.name === 'AbortError' || named.context?.name === 'TimeoutError' || named.context?.name === 'AbortError') {
    return 'network'
  }
  if (named.name === 'FunctionsFetchError') return 'network'
  const status = invokeStatus(error)
  if (status === 429) return 'quota'
  if (status === 401 || status === 403) return 'auth'
  if (status == null && named.name !== 'FunctionsHttpError' && named.name !== 'FunctionsRelayError') return 'network'
  return 'other'
}

export function scanErrorMessage(error: unknown, fallback: string): string {
  return friendlyError(error, fallback)
}

/** Sin tope, una conexión que se corta dejaría el indicador girando para siempre. */
export const SCAN_TIMEOUT_MS = 90_000

/** `quotaMessage` reemplaza el aviso del servidor cuando se acaban las lecturas. */
export async function scanCard(
  cardImageBase64: string,
  cornerImageBase64: string,
  quotaMessage?: string,
): Promise<{ read: ScanRead; cardsVisible: number; box: unknown }> {
  const { data, error } = await supabase.functions.invoke('scan-card', {
    body: { cardImageBase64, cornerImageBase64 },
    signal: AbortSignal.timeout(SCAN_TIMEOUT_MS),
  })
  if (error) {
    const kind = classifyInvokeError(error)
    if (kind === 'quota' || isQuotaError(error)) throw new ScanQuotaError(quotaMessage ?? (await readInvokeError(error)))
    throw new ScanCallError(await readInvokeError(error), kind)
  }
  const body = data as ScanBody
  if (body?.error) throw new Error(body.error)
  // `box` (o `bbox`) es la carta dentro de la imagen enviada, `[ymin, xmin, ymax, xmax]` de 0 a 1000, si vino.
  return { read: toScanRead(body), cardsVisible: positiveInt(body?.cardsVisible) ?? 1, box: body?.box ?? body?.bbox ?? null }
}

export async function scanPage(pageImageBase64: string, imageSize: string): Promise<{ cards: PageCard[]; remaining: number | null; unlimited: boolean }> {
  const { data, error } = await supabase.functions.invoke('scan-card', {
    body: { mode: 'page', cardImageBase64: pageImageBase64, imageSize },
    signal: AbortSignal.timeout(SCAN_TIMEOUT_MS),
  })
  if (error) {
    const kind = classifyInvokeError(error)
    if (kind === 'quota' || isQuotaError(error)) throw new ScanQuotaError(await readInvokeError(error))
    throw new ScanCallError(await readInvokeError(error), kind)
  }
  const body = data as { cards?: unknown; remaining?: number | null; unlimited?: boolean } | null
  const cards = Array.isArray(body?.cards) ? (body.cards as (ScanBody & { box?: unknown })[]) : []
  if (!cards.length) throw new Error('No encontré cartas en esa foto. Llena el marco con la página y evita los reflejos.')
  const unlimited = body?.unlimited === true
  return {
    cards: cards.map((card) => ({ read: toScanRead(card), box: card.box })),
    unlimited,
    remaining: !unlimited && typeof body?.remaining === 'number' ? body.remaining : null,
  }
}

export type ScanBody = {
  error?: string
  game?: string
  name?: string
  number?: string | null
  totalInSet?: number | string | null
  setCode?: string | null
  hp?: number | null
  firstAttack?: string | null
  visualRarity?: string | null
  energyType?: string | null
  borderColor?: string | null
  cardMechanic?: string | null
  artStyle?: string | null
  art_style?: string | null
  dominant_palette?: string | null
  has_scene_background?: boolean | null
  has_trainer_character?: boolean | null
  numberConfidence?: string | null
  cardsVisible?: number | null
  box?: unknown
  bbox?: unknown
  stamp?: string | null
  stampDigits?: string | null
  stampConfidence?: string | null
  confidence?: string | null
  languageConfidence?: string | null
  specialStamp?: string | null
  language?: string | null
  nameJa?: string | null
  remaining?: number | null
  unlimited?: boolean
}

export function toScanRead(body: ScanBody): ScanRead {
  const stamp = readStamp(body?.stampDigits, body?.stamp ?? body?.specialStamp, body?.stampConfidence)
  const stampUnsure = stamp == null && readStamp(null, body?.stamp ?? body?.specialStamp, null) != null
  const game = String(body?.game ?? '').toLowerCase().includes('pokemon') ? 'pokemon' : 'other'
  const printed = readPrintedNumber(body?.number, body?.totalInSet)
  const artClass = cleanArtClass(body?.art_style)
  return {
    game,
    ...joinSuffix(typeof body?.name === 'string' ? body.name.trim() : '', printed.number),
    totalInSet: printed.totalInSet,
    setCode: cleanSetCode(body?.setCode) ?? printed.setCode,
    hp: positiveInt(body?.hp),
    firstAttack: cleanLabel(body?.firstAttack),
    visualRarity: cleanLabel(body?.visualRarity),
    energyType: cleanLabel(body?.energyType),
    borderColor: cleanBorder(body?.borderColor),
    cardMechanic: cleanMechanic(body?.cardMechanic),
    artStyle: cleanArtStyle(body?.artStyle) ?? styleOfClass(artClass),
    artClass,
    dominantPalette: cleanLabel(body?.dominant_palette)?.toLowerCase() ?? null,
    hasSceneBackground: typeof body?.has_scene_background === 'boolean' ? body.has_scene_background : null,
    hasTrainerCharacter: typeof body?.has_trainer_character === 'boolean' ? body.has_trainer_character : null,
    stamp,
    stampUnsure,
    unsure: isLow(body?.confidence),
    numberUnsure: isLow(body?.numberConfidence),
    language: normalizeScanLanguage(body?.language),
    languageUnsure: isLow(body?.languageConfidence),
    nameJa: typeof body?.nameJa === 'string' && body.nameJa.trim() ? body.nameJa.trim() : null,
    unlimited: body?.unlimited === true,
    remaining: body?.unlimited === true || typeof body?.remaining !== 'number' ? null : body.remaining,
  }
}

function isLow(value: unknown): boolean {
  return typeof value === 'string' && value.trim().toLowerCase() === 'low'
}

function cleanSetCode(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const code = value.trim()
  if (!/^[A-Za-z0-9]{2,10}$/.test(code)) return null
  return code
}

function cleanLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text || /^(null|none|n\/a)$/i.test(text)) return null
  return text
}

function positiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value)
  return null
}

export function isQuotaError(error: unknown): boolean {
  return invokeStatus(error) === 429
}

/** Texto en español para un error de `functions.invoke('scan-card')`. Nunca vacío. */
export async function readInvokeError(error: unknown): Promise<string> {
  const network = 'No hay conexión para analizar la imagen.'
  const server = 'Error del servidor al analizar la imagen.'
  const quota = 'Límite diario de escaneos alcanzado'
  const light = 'No pude leer la carta. Intenta con más luz y la carta dentro del marco.'
  if (!error || typeof error !== 'object') return network
  const named = error as { name?: string; context?: unknown }
  const cause = named.context as { name?: string } | undefined
  if (named.name === 'TimeoutError' || named.name === 'AbortError' || cause?.name === 'TimeoutError' || cause?.name === 'AbortError') {
    return 'El análisis tardó demasiado. Revisa tu conexión y vuelve a intentarlo.'
  }
  if (named.name === 'FunctionsFetchError') return network
  const context = named.context as { status?: number; clone?: () => { json: () => Promise<unknown> }; json?: () => Promise<unknown> } | undefined
  const status = typeof context?.status === 'number' ? context.status : null
  if (status == null) return named.name === 'FunctionsHttpError' || named.name === 'FunctionsRelayError' ? server : network
  let bodyError = ''
  try {
    const reader = typeof context?.clone === 'function' ? context.clone() : context
    const body = (await reader?.json?.()) as { error?: unknown } | undefined
    if (typeof body?.error === 'string') bodyError = body.error.trim()
  } catch {
    bodyError = ''
  }
  const genericLight = bodyError.includes('más luz') || bodyError.includes('mas luz')
  if (status === 429) return genericLight ? quota : bodyError || quota
  if (status === 401) return bodyError || 'Tu sesión venció. Vuelve a iniciar sesión.'
  if (status >= 500) return genericLight ? server : bodyError || server
  if (bodyError) return bodyError
  if (status >= 400) return server
  return light
}
