import { readableJapaneseSetName } from '../data/japaneseSetNames.ts'
import { readableJapaneseCardName } from '../data/pokemonNamesJa.ts'
import { translateCardName } from '../text/cardEffectText.ts'
import { preferredVariant, resolveVariantId, type CardVariantPrice } from '../pricing/cardVariants.ts'
import type { BinderCardRow } from '../types/binders.ts'
import { sameSlab, type GradingCompany } from './grading.ts'
import type { FxRates } from '../pricing/fx.ts'
import type { GradedAvailability, GradedPriceResult } from '../pricing/gradedPrices.ts'
import { cardHistoryView, type HistoryRange, type PriceHistoryPoint } from '../pricing/priceChange.ts'
import { calculateCardPrices, type CardCondition, type CardLanguage, type PriceQuote } from '../pricing/priceEngine.ts'
import { cardImageList, isTcgplayerImage } from './cardImages.ts'
import { setIdFromCard } from './sets.ts'
import type { CardDetail } from './tcgdex.ts'

/** La variante que se cotiza: la elegida si existe, si no la de referencia. */
export function sheetVariant(detail: Pick<CardDetail, 'variants'> | null, variantId: string) {
  return detail?.variants.find((item) => item.id === variantId) ?? preferredVariant(detail?.variants ?? [])
}

/**
 * Precio de la ficha. Con variantes conocidas nunca se usa el precio suelto de la carta: es el de la base. El USD
 * de mercado solo cuenta si la fuente es TCGplayer (`tcgcsv`).
 */
export function sheetQuote(
  detail: CardDetail | null,
  variantId: string,
  options: { fx: FxRates; condition: CardCondition; language: CardLanguage },
): PriceQuote | null {
  if (!detail) return null
  const selected = sheetVariant(detail, variantId)
  const tcgUsd = selected ? selected.tcgUsd : detail.tcgUsd
  const cmEur = selected ? selected.cmEur : detail.cmEur
  return calculateCardPrices({
    tcgUsd,
    marketUsd: detail.priceSource === 'tcgcsv' ? tcgUsd : null,
    cmEur,
    usdToMxn: options.fx.usdToMxn,
    eurToMxn: options.fx.eurToMxn,
    rarity: detail.rarity,
    condition: options.condition,
    language: options.language,
  })
}

/** «Fuente de precio» de Detalles: en ES-LATAM el precio combina TCGplayer con Cardmarket cuando hay de los dos. */
export function priceSourceLabel(detail: CardDetail, variantId: string, language: CardLanguage): string {
  const selected = sheetVariant(detail, variantId)
  const tcgUsd = selected ? selected.tcgUsd : detail.tcgUsd
  const cmEur = selected ? selected.cmEur : detail.cmEur
  if (language === 'ES-LATAM' && cmEur != null) return tcgUsd != null ? 'TCGplayer + Cardmarket' : 'Cardmarket'
  return 'TCGplayer'
}

/** Nombre de la carta en el idioma elegido. */
export function sheetTitle(detail: CardDetail | null, language: CardLanguage, fallback: string | null | undefined): string {
  if (!detail) return fallback || 'Carta'
  if (language === 'JP') return readableJapaneseCardName(detail.nameJa || detail.nameEn || detail.nameEs || 'Carta', detail.nameEn)
  if (language === 'ES-LATAM') return translateCardName(detail.nameEs || detail.nameEn || 'Carta', language)
  return detail.nameEn || detail.nameEs || 'Carta'
}

/**
 * El historial es de cartas NM: con otra condición se lleva a la misma escala antes de compararlo con el precio
 * de hoy. `nmMxn` es el precio NM de hoy; null si la condición ya es NM.
 */
export function sheetHistory(
  points: PriceHistoryPoint[],
  range: HistoryRange,
  headlineMxn: number | null,
  nmMxn: number | null | undefined,
): PriceHistoryPoint[] {
  const share = nmMxn && headlineMxn != null ? headlineMxn / nmMxn : 1
  return cardHistoryView(
    points.map((point) => ({ ...point, mxn: point.mxn * share })),
    range,
    headlineMxn,
  )
}

/** La fila de la carpeta con esta misma copia (idioma, condición, variante y slab): la que cambia `- 1 +`. */
export function sheetStack(
  cards: BinderCardRow[],
  copy: {
    cardId: string
    language: CardLanguage
    condition: CardCondition
    variant: string
    variants: CardVariantPrice[]
    gradingCompany: GradingCompany | null
    grade: string | null
  },
): BinderCardRow | null {
  return (
    cards.find(
      (card) =>
        card.card_id === copy.cardId &&
        card.language === copy.language &&
        card.condition === copy.condition &&
        resolveVariantId(card.variant, copy.variants) === copy.variant &&
        sameSlab(card, copy),
    ) ?? null
  )
}

export const NO_GRADED_PRICES = 'Sin precios de referencia en gradeadas para esta carta.'

/** Verdadero si ya se consultó la carta y esa certificadora (o ninguna, sin `company`) tiene precio. */
export function gradedMissing(availability: GradedAvailability | null, company?: GradingCompany): boolean {
  if (!availability?.checked) return false
  if (company) return !availability.grades[company]?.length
  return Object.values(availability.grades).every((grades) => !grades?.length)
}

/** Nota bajo las certificadoras con `Raw` activo. Sin consulta previa no se afirma que falten precios. */
export function gradedOverviewText(availability: GradedAvailability | null): string | null {
  if (!availability) return null
  if (gradedMissing(availability)) return NO_GRADED_PRICES
  return availability.checked ? null : 'Elige una certificadora para buscar su precio de referencia.'
}

/** Lo que dice `Gradeadas` cuando el grado elegido no tiene precio: nunca se queda vacío ni muestra el de Raw. */
export function gradedEmptyText(
  result: GradedPriceResult | null,
  company: GradingCompany,
  grade: string,
  availability: GradedAvailability | null,
): string {
  if (result?.reason === 'daily_limit') return 'Llegaste al límite de consultas de hoy. Mañana puedes buscar más grados.'
  if (result && !result.available) return 'No pude consultar las gradeadas en este momento. Intenta más tarde.'
  const others = (availability?.grades[company] ?? []).filter((item) => item !== grade)
  if (others.length > 0) return `Sin precio registrado en ${company} ${grade} para esta carta. Sí hay en ${company} ${others.join(', ')}.`
  return `Sin precio registrado en ${company} para esta carta.`
}

/** «Ref. ventas eBay (EN · 4 ventas)». En ES-LATAM aclara que las ventas son de la edición en inglés. */
export function gradedSourceText(sampleCount: number, language: CardLanguage): string {
  const sales = `${sampleCount} ${sampleCount === 1 ? 'venta' : 'ventas'}`
  return language === 'ES-LATAM' ? `Ref. ventas eBay (EN · ${sales})` : `Ref. ventas eBay (${sales})`
}

/**
 * URLs del arte de la ficha en el idioma elegido, de la mejor a la de respaldo. Mientras carga el detalle usa la
 * foto con la que se abrió; la de TCGplayer sirve si la edición no tiene escaneo.
 */
export function sheetArt(
  detail: Pick<CardDetail, 'imageUrl' | 'imageFallbackUrl'> | null,
  preview: { imageUrl?: string | null; imageFallbackUrl?: string | null } | null,
  language: CardLanguage,
): { low: string[]; high: string[] } {
  const source = {
    imageUrl: detail?.imageUrl ?? preview?.imageUrl,
    imageFallbackUrl: detail?.imageFallbackUrl ?? preview?.imageFallbackUrl,
    imageMarket: [preview?.imageFallbackUrl, preview?.imageUrl].find(isTcgplayerImage) ?? null,
  }
  return { low: cardImageList(source, language, 'grid'), high: cardImageList(source, language, 'high') }
}

/** Arte de la carta en el idioma elegido, con la otra edición como respaldo. */
export function cardImageForLanguage(
  detail: { imageUrl: string | null; imageFallbackUrl: string | null },
  language: CardLanguage,
): { src: string; fallback: string | null } {
  const primary = detail.imageUrl
  const alternate = detail.imageFallbackUrl
  const spanish = primary?.includes('/es/') ? primary : alternate?.includes('/es/') ? alternate : null
  const english =
    (primary?.includes('/en/') ? primary : null) ??
    (alternate?.includes('/en/') ? alternate : null) ??
    (spanish ? spanish.replace(/\/es\//, '/en/') : primary)
  if (language === 'JP') {
    const japanese =
      (primary?.includes('/ja/') ? primary : null) ??
      (alternate?.includes('/ja/') ? alternate : null) ??
      primary
    return { src: japanese ?? '', fallback: alternate && alternate !== japanese ? alternate : null }
  }
  if (language === 'EN') return { src: english ?? primary ?? '', fallback: null }
  return {
    src: spanish ?? english ?? primary ?? '',
    fallback: spanish && english && spanish !== english ? english : null,
  }
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Nombre de la expansión en el idioma elegido; el otro solo si es distinto. */
export function setCaption(language: CardLanguage, detail: CardDetail): { primary: string; secondary: string | null } {
  const es = detail.setNameEs?.trim() || ''
  const en = detail.setNameEn?.trim() || ''
  if (language === 'JP') {
    const setId = setIdFromCard(detail.id)
    return { primary: readableJapaneseSetName(setId, detail.setNameEn || detail.setName || en || es), secondary: null }
  }
  const primary = language === 'ES-LATAM' ? es || en || detail.setName : en || es || detail.setName
  const other = language === 'ES-LATAM' ? en : es
  const secondary = other && fold(other) !== fold(primary) ? other : null
  return { primary, secondary }
}
