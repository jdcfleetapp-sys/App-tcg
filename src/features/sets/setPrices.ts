import type { CardLanguage } from '../../engine/priceEngine'
import { loadPriceCache } from '../../services/binders'
import { parseStoredVariants, type CardVariantPrice } from '../../services/cardVariants'
import { quoteForCard, type SetCard, type SetQuote } from '../../services/sets'
import { getEuropeanPrices, isSheetPrice } from '../../services/tcgdex'

/** Lo que la ficha sabe de una carta además del USD de su expansión. */
export type SheetFacts = {
  variants: CardVariantPrice[]
  rarity: string
  /** Precio guardado hoy: la ficha lo usa tal cual, también su USD. */
  current: boolean
}

const CONCURRENCY = 8
const REPORT_MS = 400

/**
 * Lee lo guardado de toda la expansión y después Cardmarket carta por carta, como la ficha. Mientras llega el
 * precio del día se usa el último EUR guardado. En EN y JP el EUR solo cuenta si falta el USD.
 */
export async function loadSheetFacts(
  cards: SetCard[],
  quotes: SetQuote[],
  language: CardLanguage,
  onProgress: (facts: Map<string, SheetFacts>) => void,
  isActive: () => boolean,
): Promise<void> {
  const facts = new Map<string, SheetFacts>()
  const cache = await loadPriceCache(cards.map((card) => card.id)).catch(() => new Map<string, never>())
  for (const [id, row] of cache) {
    const stored = parseStoredVariants(row.variants_pricing)
    if (stored) facts.set(id, { variants: stored.variants, rarity: row.rarity ?? '', current: isSheetPrice(row.updated_at, row.variants_pricing) })
  }
  if (!isActive()) return
  onProgress(new Map(facts))

  const queue = cards.filter((card) => {
    if (facts.get(card.id)?.current) return false
    if (language === 'ES-LATAM') return true
    const quote = quoteForCard(card, quotes)
    return quote?.marketUsd == null && !quote?.variants?.some((variant) => variant.tcgUsd != null)
  })
  let reported = Date.now()
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      for (let card = queue.shift(); card && isActive(); card = queue.shift()) {
        const prices = await getEuropeanPrices(card.id)
        if (!prices) continue
        facts.set(card.id, { ...prices, current: false })
        if (isActive() && Date.now() - reported >= REPORT_MS) {
          reported = Date.now()
          onProgress(new Map(facts))
        }
      }
    }),
  )
  if (isActive()) onProgress(new Map(facts))
}
