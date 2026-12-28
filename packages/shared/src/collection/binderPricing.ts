import {
  calculateCardPrices,
  CASH_SHARE,
  type CardCondition,
  type CardLanguage,
} from '../pricing/priceEngine.ts'
import { plural } from '../text/plural.ts'
import {
  mergeMarketPrices,
  parseStoredVariants,
  preferredVariant,
  resolveVariant,
  resolveVariantId,
  type CardVariantPrice,
} from '../pricing/cardVariants.ts'
import { FX_FALLBACK, getFxRates, type FxRates } from '../pricing/fx.ts'
import { loadPriceCache, type BinderCardRow, type CachePrice } from './binders.ts'
import { isJapaneseCardId } from '../catalog/cardLanguage.ts'
import { translateCardName } from '../text/cardEffectText.ts'
import { requestPriceRefresh } from '../pricing/refreshPrices.ts'
import { getCardVariantPrices } from '../catalog/tcgdex.ts'
import {
  baseQuote,
  getJapaneseSetCards,
  getSetCards,
  listJapaneseSetSeries,
  listSetSeries,
  loadSetQuotes,
  quoteForCard,
  setIdFromCard,
  type SetCard,
} from '../catalog/sets.ts'
import {
  fillMarketImages,
  hydrateBinderCatalog,
  identityFromCache,
  isRawCardLabel,
  localIdFromCardId,
  type CatalogIdentity,
} from './binderCatalog.ts'

export const FALLBACK_FX: FxRates = { ...FX_FALLBACK, source: 'fallback' }

export type PricedBinderLine = {
  id: string
  cardId: string
  name: string
  setName: string
  numberLabel: string
  imageUrl: string | null
  language: CardLanguage
  condition: CardCondition
  variant: string
  /** La variante de referencia de la carta: la única que comparte la serie `normal` del historial. */
  isBaseVariant: boolean
  quantity: number
  pricePaid: number | null
  gradingCompany: BinderCardRow['grading_company']
  grade: string | null
  certNumber: string | null
  gradedValueMxn: number | null
  /** Gradeada sin valor anotado: su precio es el de la carta sin gradear. */
  gradedAsRaw: boolean
  notes: string | null
  intercambio: number | null
  efectivo: number | null
}

export type BinderTotals = {
  intercambio: number
  efectivo: number
  quantity: number
  balance: number | null
  /** Copias con costo pagado que quedan fuera de `balance` por no tener precio de referencia. */
  unpriced: number
}

export type PaidPerformance = {
  /** Lo pagado y lo que valen hoy, solo de las cartas que cuentan; null si no hay ninguna. */
  paidMxn: number | null
  valueMxn: number
  gainMxn: number | null
  gainPct: number | null
  unpriced: number
}

export type BinderQuoteState = {
  cache: Map<string, CachePrice>
  identities: Map<string, CatalogIdentity>
  variants: Map<string, CardVariantPrice[]>
  fx: FxRates
}

function asLanguage(value: CardLanguage | null): CardLanguage {
  if (value === 'EN' || value === 'JP') return value
  return 'ES-LATAM'
}

function asCondition(value: CardCondition | null): CardCondition {
  if (value === 'LP' || value === 'MP' || value === 'HP' || value === 'DMG') return value
  return 'NM'
}

/** Cero no es un precio: una carta de centavos se redondea a cero y parecería que no vale nada. */
function positivePrice(value: number | null): number | null {
  // Menos de medio centavo se mostraría como cero.
  return value != null && value >= 0.005 ? value : null
}

/**
 * Rendimiento de las cartas con costo pagado y precio de referencia, los dos mayores que cero. Sin precio
 * no se sabe si ganó o perdió: esas copias solo se cuentan aparte.
 */
export function paidPerformance(lines: PricedBinderLine[]): PaidPerformance {
  let paidMxn = 0
  let valueMxn = 0
  let unpriced = 0
  let counted = false
  for (const line of lines) {
    const paid = positivePrice(line.pricePaid)
    if (paid == null) continue
    const value = positivePrice(line.intercambio)
    if (value == null) {
      unpriced += line.quantity
      continue
    }
    counted = true
    paidMxn += paid * line.quantity
    valueMxn += value * line.quantity
  }
  if (!counted) return { paidMxn: null, valueMxn: 0, gainMxn: null, gainPct: null, unpriced }
  const gainMxn = valueMxn - paidMxn
  return { paidMxn, valueMxn, gainMxn, gainPct: (gainMxn / paidMxn) * 100, unpriced }
}

export function unpricedNote(count: number): string {
  return count === 1
    ? '1 carta sin precio de referencia excluida del rendimiento.'
    : `${count} cartas sin precio de referencia excluidas del rendimiento.`
}

export function progressLabel(copies: number, cards: number): string {
  return `${copiesLabel(copies)} · ${plural(cards, 'carta')}`
}

/**
 * Pie de la gráfica: el denominador coincide con Progreso (`cartas` únicas).
 * Si hay más filas que cartas, se aclara que son registros o variantes distintas.
 */
export function portfolioChartBase(compared: number, records: number): string | undefined {
  if (compared >= records) return undefined
  return `Base comparable: ${compared} de ${records} registros`
}

export function paidCardsNote(lines: Pick<PricedBinderLine, 'cardId' | 'pricePaid'>[]): string | undefined {
  const unique = new Set(lines.map((line) => line.cardId)).size
  const withCost = new Set(lines.filter((line) => positivePrice(line.pricePaid) != null).map((line) => line.cardId)).size
  if (withCost === 0 || withCost >= unique) return undefined
  return withCost === 1 ? 'En 1 carta con costo' : `En ${withCost} cartas con costo`
}

export function portfolioChartNote(compared: number, records: number, uniqueCards: number): string | undefined {
  if (compared >= records) return undefined
  const scope =
    records !== uniqueCards
      ? `${records} registros (${plural(uniqueCards, 'carta')})`
      : plural(uniqueCards, 'carta')
  return `La variación compara ${compared} de ${scope}: las que tienen precio guardado al inicio y al final del periodo.`
}

export function copiesLabel(copies: number): string {
  return plural(copies, 'copia')
}

/** Aviso de una gradeada sin valor propio; null si no hace falta. En una carpeta ajena no dice qué anotó su dueño. */
export function gradedNotice(line: Pick<PricedBinderLine, 'gradedAsRaw' | 'intercambio'>, own: boolean): string | null {
  if (!line.gradedAsRaw) return null
  if (line.intercambio == null) return own ? 'Sin precio de gradeada' : null
  return own ? 'Sin precio de gradeada — valuada como raw' : 'Valuada como raw'
}

/** Las de mayor valor total, contando todas las copias. */
export function topBinderLines(lines: PricedBinderLine[], limit = 5): PricedBinderLine[] {
  return lines
    .filter((line) => positivePrice(line.intercambio) != null)
    .sort((a, b) => (b.intercambio ?? 0) * b.quantity - (a.intercambio ?? 0) * a.quantity)
    .slice(0, limit)
}

export type LineSort = 'precio' | 'nombre' | 'numero'

/** Número para ordenar: la cifra antes de `/` (`084/103` → 84); las que no tienen cifra van al final. */
function numberOrder(label: string): number {
  const digits = /\d+/.exec(label.split('/')[0] ?? '')
  return digits ? Number(digits[0]) : Number.POSITIVE_INFINITY
}

/** Cartas de una carpeta: por precio (mayor primero, sin precio al final), nombre, o número dentro de cada expansión. */
export function sortBinderLines<T extends Pick<PricedBinderLine, 'name' | 'numberLabel' | 'setName' | 'intercambio'>>(lines: T[], by: LineSort): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, 'es')
  return [...lines].sort((a, b) => {
    if (by === 'nombre') return byName(a, b)
    if (by === 'numero') {
      const set = a.setName.localeCompare(b.setName, 'es')
      if (set !== 0) return set
      return numberOrder(a.numberLabel) - numberOrder(b.numberLabel) || a.numberLabel.localeCompare(b.numberLabel) || byName(a, b)
    }
    if (a.intercambio == null && b.intercambio == null) return byName(a, b)
    if (a.intercambio == null) return 1
    if (b.intercambio == null) return -1
    return b.intercambio - a.intercambio || byName(a, b)
  })
}

export function sumBinderLines(lines: PricedBinderLine[]): BinderTotals {
  let intercambio = 0
  let efectivo = 0
  let quantity = 0
  for (const line of lines) {
    quantity += line.quantity
    intercambio += (line.intercambio ?? 0) * line.quantity
    efectivo += (line.efectivo ?? 0) * line.quantity
  }
  const { gainMxn, unpriced } = paidPerformance(lines)
  return { intercambio, efectivo, quantity, balance: gainMxn, unpriced }
}

function displayName(
  cardId: string,
  language: CardLanguage,
  cache: CachePrice | undefined,
  identity: CatalogIdentity | undefined,
): string {
  const es = identity?.nameEs || cache?.name_es
  const en = identity?.nameEn || cache?.name_en
  if (language === 'EN' || language === 'JP') {
    if (!isRawCardLabel(en, cardId)) return en!
    if (!isRawCardLabel(es, cardId)) return es!
  } else {
    if (!isRawCardLabel(es, cardId)) return translateCardName(es!, language)
    if (!isRawCardLabel(en, cardId)) return translateCardName(en!, language)
  }
  const localId = identity?.localId || cache?.local_id || localIdFromCardId(cardId)
  return localId ? `Carta ${localId}` : 'Carta'
}

export function lineFrom(
  card: BinderCardRow,
  cache: CachePrice | undefined,
  identity: CatalogIdentity | undefined,
  variants: CardVariantPrice[] | undefined,
  fx: FxRates,
): PricedBinderLine {
  const language = asLanguage(card.language)
  const condition = asCondition(card.condition)
  const known = variants ?? []
  const match = resolveVariant(card.variant, known)
  // El precio suelto del caché es el de la variante base: no sirve para otra.
  const loose = known.length === 0 && card.variant === 'normal' ? cache : undefined
  const quote = calculateCardPrices({
    tcgUsd: match?.tcgUsd ?? loose?.tcg_usd ?? null,
    cmEur: match?.cmEur ?? loose?.cm_eur ?? null,
    usdToMxn: fx.usdToMxn,
    eurToMxn: fx.eurToMxn,
    rarity: cache?.rarity ?? '',
    condition,
    language,
  })
  const graded = card.grading_company ? positivePrice(card.graded_value_mxn) : null
  const intercambio = positivePrice(graded ?? quote.intercambio)
  const efectivo = intercambio == null ? null : graded == null ? quote.efectivo : graded * CASH_SHARE
  return {
    id: card.id,
    cardId: card.card_id,
    name: displayName(card.card_id, language, cache, identity),
    setName: identity?.setName || cache?.set_name || '',
    numberLabel: identity?.numberLabel || identity?.localId || cache?.local_id || localIdFromCardId(card.card_id),
    imageUrl: identity?.imageUrl || cache?.image_url || null,
    language,
    condition,
    variant: resolveVariantId(card.variant, known),
    isBaseVariant: known.length === 0 ? card.variant === 'normal' : match != null && match.id === preferredVariant(known)?.id,
    quantity: card.quantity,
    pricePaid: card.price_paid_mxn,
    gradingCompany: card.grading_company,
    grade: card.grade,
    certNumber: card.cert_number,
    gradedValueMxn: card.graded_value_mxn,
    gradedAsRaw: card.grading_company != null && graded == null,
    notes: card.notes ?? null,
    intercambio,
    efectivo,
  }
}

export function variantsFromCache(cache: CachePrice | undefined): CardVariantPrice[] {
  const stored = parseStoredVariants(cache?.variants_pricing)
  if (stored?.variants.length) return stored.variants
  if (cache?.tcg_usd != null || cache?.cm_eur != null) {
    return [{ id: 'normal', tcgUsd: cache.tcg_usd, cmEur: cache.cm_eur }]
  }
  return []
}

const PRICE_TTL_MS = 24 * 60 * 60 * 1000

/** Falta la fila o tiene más de un día: el servidor debe volver a calcularla. */
export function isStalePrice(cache: CachePrice | undefined): boolean {
  const age = Date.now() - Date.parse(cache?.updated_at ?? '')
  return !Number.isFinite(age) || age >= PRICE_TTL_MS
}

export function needsPrice(card: BinderCardRow, cache: CachePrice | undefined, variants: CardVariantPrice[]): boolean {
  const match = resolveVariant(card.variant, variants)
  if (match && (match.tcgUsd != null || match.cmEur != null)) return false
  if (variants.length === 0 && card.variant === 'normal' && (cache?.tcg_usd != null || cache?.cm_eur != null)) return false
  return true
}

async function mapPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>) {
  let index = 0
  async function worker() {
    while (index < items.length) {
      const current = index
      index += 1
      const item = items[current]
      if (item !== undefined) await task(item)
    }
  }
  const workers = Math.min(limit, items.length)
  if (workers === 0) return
  await Promise.all(Array.from({ length: workers }, () => worker()))
}

export function priceBinderCards(cards: BinderCardRow[], state: BinderQuoteState): PricedBinderLine[] {
  return cards.map((card) =>
    lineFrom(card, state.cache.get(card.card_id), state.identities.get(card.card_id), state.variants.get(card.card_id), state.fx),
  )
}

export async function loadBinderQuoteState(cardIds: string[]): Promise<BinderQuoteState> {
  const unique = [...new Set(cardIds.filter(Boolean))]
  const fx = await getFxRates().catch(() => FALLBACK_FX)
  if (unique.length === 0) {
    return { cache: new Map(), identities: new Map(), variants: new Map(), fx }
  }
  let cache = await loadPriceCache(unique)
  const hydrated = await hydrateBinderCatalog(unique)
  if (hydrated.size > 0) cache = await loadPriceCache(unique)
  const identities = new Map<string, CatalogIdentity>()
  const variants = new Map<string, CardVariantPrice[]>()
  for (const cardId of unique) {
    const row = cache.get(cardId)
    const identity = hydrated.get(cardId) ?? identityFromCache(cardId, row)
    if (identity) identities.set(cardId, identity)
    const stored = variantsFromCache(row)
    if (stored.length > 0) variants.set(cardId, stored)
  }
  await fillMarketImages(unique, identities, cache)
  return { cache, identities, variants, fx }
}

export async function refreshMissingBinderPrices(
  cards: BinderCardRow[],
  state: BinderQuoteState,
  onSet?: (next: BinderQuoteState) => void,
): Promise<BinderQuoteState> {
  const missing = cards.filter((card) =>
    needsPrice(card, state.cache.get(card.card_id), state.variants.get(card.card_id) ?? []),
  )
  if (missing.length === 0) return state
  requestPriceRefresh(missing.map((card) => card.card_id))

  const bySet = new Map<string, BinderCardRow[]>()
  for (const card of missing) {
    // Un set japonés y uno occidental pueden compartir código: cada uno va con su mercado.
    const key = `${isJapaneseCardId(card.card_id) ? 'jp' : 'western'}:${setIdFromCard(card.card_id)}`
    const list = bySet.get(key) ?? []
    list.push(card)
    bySet.set(key, list)
  }

  let setNames = new Map<string, string>()
  try {
    const japanese = [...bySet.keys()].some((key) => key.startsWith('jp:'))
    const [western, jp] = await Promise.all([listSetSeries(), japanese ? listJapaneseSetSeries().catch(() => []) : []])
    setNames = new Map([
      ...western.flatMap((serie) => serie.sets.map((set) => [`western:${set.id}`, set.nameEn || set.nameLatam] as const)),
      ...jp.flatMap((serie) => serie.sets.map((set) => [`jp:${set.id}`, set.nameEn || set.nameLatam] as const)),
    ])
  } catch {
    setNames = new Map()
  }

  let current = state
  for (const [key, setCards] of bySet) {
    const market = key.startsWith('jp:') ? 'jp' : 'western'
    const setId = key.slice(key.indexOf(':') + 1)
    const setCardIds = [...new Set(setCards.map((card) => card.card_id))]
    const refreshedVariants = new Map<string, CardVariantPrice[]>()
    const refreshedCache = new Map<string, CachePrice>()

    try {
      const setNameEn = setNames.get(key) || ''
      const quotes = await loadSetQuotes(setId, setNameEn, market)
      let catalogById = new Map<string, SetCard>()
      try {
        const { cards: catalogCards } = market === 'jp' ? await getJapaneseSetCards(setId) : await getSetCards(setId)
        catalogById = new Map(catalogCards.map((card) => [card.id, card]))
      } catch {
        catalogById = new Map()
      }
      for (const cardId of setCardIds) {
        const catalog = catalogById.get(cardId)
        const row = current.cache.get(cardId)
        const identity = current.identities.get(cardId)
        const localId = catalog?.localId || identity?.localId || row?.local_id || localIdFromCardId(cardId)
        const quote = quoteForCard(
          catalog ?? {
            localId,
            name: identity?.nameEs || row?.name_es || cardId,
            nameEn: identity?.nameEn || row?.name_en || cardId,
            numberLabel: localId,
          },
          quotes,
        )
        if (!quote) continue
        const existing = current.variants.get(cardId) ?? []
        if (quote.variants) refreshedVariants.set(cardId, withStoredEuro(mergeMarketPrices(quote.variants, existing), row?.cm_eur ?? null))
        const baseUsd = baseQuote(quote).tcgUsd
        if (baseUsd == null) continue
        refreshedCache.set(cardId, {
          card_id: cardId,
          name_en: row?.name_en || catalog?.nameEn || identity?.nameEn || cardId,
          name_es: row?.name_es ?? catalog?.name ?? identity?.nameEs ?? null,
          set_name: row?.set_name ?? identity?.setName ?? null,
          local_id: row?.local_id ?? localId,
          rarity: quote.rarity || row?.rarity || null,
          image_url: row?.image_url ?? identity?.imageUrl ?? null,
          tcg_usd: baseUsd,
          cm_eur: row?.cm_eur ?? null,
          variants_pricing: row?.variants_pricing ?? null,
          updated_at: row?.updated_at ?? null,
        })
        if (!refreshedVariants.has(cardId) && existing.length === 0) {
          refreshedVariants.set(cardId, [{ id: 'normal', tcgUsd: baseUsd, cmEur: row?.cm_eur ?? null }])
        }
      }
    } catch {
      // Si el grupo de la expansión no responde, se intenta el precio por carta de ese set.
    }

    const stillMissing = setCards.filter((card) => {
      const priced = refreshedVariants.get(card.card_id) ?? current.variants.get(card.card_id) ?? []
      return needsPrice(card, refreshedCache.get(card.card_id) ?? current.cache.get(card.card_id), priced)
    })
    await mapPool([...new Set(stillMissing.map((card) => card.card_id))], 4, async (cardId) => {
      const prices = await getCardVariantPrices(cardId)
      if (prices.length > 0) refreshedVariants.set(cardId, fillPrices(refreshedVariants.get(cardId) ?? [], prices))
    })

    if (refreshedCache.size === 0 && refreshedVariants.size === 0) continue
    const nextCache = new Map(current.cache)
    const nextVariants = new Map(current.variants)
    for (const [cardId, row] of refreshedCache) nextCache.set(cardId, row)
    for (const [cardId, prices] of refreshedVariants) nextVariants.set(cardId, prices)
    current = { ...current, cache: nextCache, variants: nextVariants }
    onSet?.(current)
  }
  return current
}

/**
 * El `cm_eur` suelto del caché es el de la variante base. Sin él, ES-LATAM se calcularía solo con TCGplayer
 * y el precio saltaría hasta la siguiente actualización.
 */
export function withStoredEuro(variants: CardVariantPrice[], cmEur: number | null): CardVariantPrice[] {
  if (cmEur == null || variants.some((variant) => variant.cmEur != null)) return variants
  const base = preferredVariant(variants)
  return variants.map((variant) => (variant === base ? { ...variant, cmEur } : variant))
}

/** Completa los huecos de cada variante con el precio de esa misma variante en la otra fuente. */
function fillPrices(primary: CardVariantPrice[], secondary: CardVariantPrice[]): CardVariantPrice[] {
  if (primary.length === 0) return secondary
  return primary.map((variant) => {
    const other = secondary.find((item) => item.id === variant.id)
    return { ...variant, tcgUsd: variant.tcgUsd ?? other?.tcgUsd ?? null, cmEur: variant.cmEur ?? other?.cmEur ?? null }
  })
}
