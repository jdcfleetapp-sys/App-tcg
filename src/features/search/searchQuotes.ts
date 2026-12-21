import { calculateCardPrices, type CardLanguage } from '../../engine/priceEngine'
import { preferredVariant } from '../../services/cardVariants'
import { getFxRates } from '../../services/fx'
import { loadCachedQuotes, type CachedQuote } from '../../services/priceHistory'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { loadSetQuotes, quoteForCard, type SetCard } from '../../services/sets'
import { getCardVariantPrices, type CardHit } from '../../services/tcgdex'

const API_BATCH = 6
const API_CONCURRENCY = 3

function asSetCard(hit: CardHit): SetCard {
  return {
    id: hit.id,
    localId: hit.localId,
    name: hit.name,
    nameEn: hit.nameEn,
    numberLabel: hit.numberLabel,
    imageEs: null,
    imageEn: null,
    imageMarket: null,
    imageFromApi: Boolean(hit.imageUrl),
  }
}

function quoteFromUsd(
  marketUsd: number | null,
  cmEur: number | null,
  rarity: string,
  language: CardLanguage,
  fx: { usdToMxn: number; eurToMxn: number },
): number | null {
  return calculateCardPrices({
    tcgUsd: marketUsd,
    marketUsd,
    cmEur,
    usdToMxn: fx.usdToMxn,
    eurToMxn: fx.eurToMxn,
    rarity,
    condition: 'NM',
    language,
  }).intercambio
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

export async function loadSearchQuotes(
  hits: CardHit[],
  language: CardLanguage,
  onProgress: (quotes: Map<string, CachedQuote>) => void,
): Promise<Map<string, CachedQuote>> {
  const quotes = await loadCachedQuotes(
    hits.map((hit) => hit.id),
    language,
  )
  onProgress(new Map(quotes))

  const fx = await getFxRates().catch(() => ({ usdToMxn: 20, eurToMxn: 21.5, source: 'fallback' as const }))
  const bySet = new Map<string, CardHit[]>()
  for (const hit of hits) {
    const list = bySet.get(hit.setId) ?? []
    list.push(hit)
    bySet.set(hit.setId, list)
  }

  for (const [setId, setHits] of bySet) {
    const setNameEn = setHits.find((hit) => hit.setNameEn)?.setNameEn || setHits[0]?.setName || ''
    try {
      const japanese = language === 'JP' || setHits.some((hit) => isJapaneseCardId(hit.id))
      const setQuotes = await loadSetQuotes(setId, setNameEn, japanese ? 'jp' : 'western')
      for (const hit of setHits) {
        const match = quoteForCard(asSetCard(hit), setQuotes)
        const priceMxn = quoteFromUsd(match?.marketUsd ?? null, null, match?.rarity ?? '', language, fx)
        if (priceMxn == null) continue
        quotes.set(hit.id, {
          priceMxn,
          rarity: match?.rarity?.trim() || quotes.get(hit.id)?.rarity || null,
        })
      }
      onProgress(new Map(quotes))
    } catch {
      // El lote por carta cubre lo que el set no pudo cotizar.
    }
  }

  const stillMissing = hits.filter((hit) => quotes.get(hit.id)?.priceMxn == null)
  for (let start = 0; start < stillMissing.length; start += API_BATCH) {
    const batch = stillMissing.slice(start, start + API_BATCH)
    await mapPool(batch, API_CONCURRENCY, async (hit) => {
      try {
        const variants = await getCardVariantPrices(hit.id)
        const preferred = preferredVariant(variants)
        const priceMxn = quoteFromUsd(
          preferred?.tcgUsd ?? null,
          preferred?.cmEur ?? null,
          quotes.get(hit.id)?.rarity ?? '',
          language,
          fx,
        )
        if (priceMxn == null) return
        quotes.set(hit.id, {
          priceMxn,
          rarity: quotes.get(hit.id)?.rarity ?? null,
        })
      } catch {
        // La carta queda sin precio si la API no responde.
      }
    })
    onProgress(new Map(quotes))
  }

  return quotes
}
