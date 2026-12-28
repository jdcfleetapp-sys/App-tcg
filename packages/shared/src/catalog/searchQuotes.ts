import { calculateCardPrices, type CardLanguage } from '../pricing/priceEngine.ts'
import { preferredVariant } from '../pricing/cardVariants.ts'
import { getFxRates, peekFxRates } from '../pricing/fx.ts'
import { loadCachedQuotes, type CachedQuote } from '../pricing/priceHistory.ts'
import { sheetVariants } from '../pricing/setMarket.ts'
import { isJapaneseCardId } from './cardLanguage.ts'
import { cleanMarketCardName, hasJapaneseScript, readableJapaneseCardName } from '../data/pokemonNamesJa.ts'
import { cardImageFromTcgcsv, baseQuote, loadSetCardImages, loadSetQuotes, quoteForCard, quoteLanguageForCard, type SetCard } from './sets.ts'
import { getBilingualSets, getCardVariantPrices, getEuropeanPrices, type CardHit } from './tcgdex.ts'

const API_BATCH = 6
const API_CONCURRENCY = 3
const EURO_CONCURRENCY = 6
const SET_CONCURRENCY = 4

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

/** Con `sheetPrices` consulta además Cardmarket carta por carta, para mostrar el mismo precio que la ficha. */
export async function loadSearchQuotes(
  hits: CardHit[],
  language: CardLanguage,
  onProgress: (quotes: Map<string, CachedQuote>) => void,
  { sheetPrices = false }: { sheetPrices?: boolean } = {},
): Promise<Map<string, CachedQuote>> {
  const langById = new Map<string, CardLanguage>()
  await Promise.all(
    hits.map(async (hit) => {
      langById.set(hit.id, await quoteLanguageForCard(hit.id, language))
    }),
  )
  const langOf = (cardId: string) => langById.get(cardId) ?? language
  const quotes = new Map<string, CachedQuote>()
  const byLang = new Map<CardLanguage, string[]>()
  for (const hit of hits) {
    const lang = langOf(hit.id)
    const list = byLang.get(lang) ?? []
    list.push(hit.id)
    byLang.set(lang, list)
  }
  for (const [lang, ids] of byLang) {
    for (const [id, quote] of await loadCachedQuotes(ids, lang)) quotes.set(id, quote)
  }
  onProgress(new Map(quotes))

  const fx = await getFxRates().catch(() => peekFxRates())
  const bySet = new Map<string, CardHit[]>()
  for (const hit of hits) {
    const list = bySet.get(hit.setId) ?? []
    list.push(hit)
    bySet.set(hit.setId, list)
  }

  // TCGCSV solo conoce el nombre en inglés: con `Sombras Ardientes` no devuelve precios y queda el guardado.
  const englishNames = new Map((await getBilingualSets().catch(() => [])).map((set) => [set.id, set.nameEn]))
  const european = new Map<string, NonNullable<Awaited<ReturnType<typeof getEuropeanPrices>>>>()
  if (sheetPrices && language !== 'JP') {
    await mapPool(hits.filter((hit) => !quotes.get(hit.id)?.current), EURO_CONCURRENCY, async (hit) => {
      const prices = await getEuropeanPrices(hit.id)
      if (prices) european.set(hit.id, prices)
    })
  }
  await mapPool([...bySet], SET_CONCURRENCY, async ([setId, setHits]) => {
    const setNameEn = (language === 'JP' ? null : englishNames.get(setId)) || setHits.find((hit) => hit.setNameEn)?.setNameEn || setHits[0]?.setName || ''
    try {
      const japanese = language === 'JP' || setHits.some((hit) => isJapaneseCardId(hit.id))
      const setQuotes = await loadSetQuotes(setId, setNameEn, japanese ? 'jp' : 'western')
      const images = japanese ? await loadSetCardImages(setId, setNameEn, 'jp').catch(() => ({ byNumber: {}, byName: {} })) : null
      for (const hit of setHits) {
        const match = quoteForCard(asSetCard(hit), setQuotes)
        const marketName = match?.label ? cleanMarketCardName(match.label) : ''
        const label =
          japanese && marketName && !hasJapaneseScript(marketName)
            ? marketName
            : japanese
              ? readableJapaneseCardName(hit.nameJa || hit.name, marketName)
              : null
        const marketImage = images ? cardImageFromTcgcsv(asSetCard(hit), images) : null
        if (marketImage) hit.imageMarket = marketImage
        const previous = quotes.get(hit.id)
        if (sheetPrices && previous?.current) continue
        const euro = european.get(hit.id)
        const sheet = euro ? preferredVariant(sheetVariants(match, euro.variants)) : null
        if (euro && sheet) {
          const priceMxn = quoteFromUsd(sheet.tcgUsd, sheet.cmEur, euro.rarity, langOf(hit.id), fx)
          if (priceMxn != null) {
            const rarity = match?.rarity?.trim() || previous?.rarity || euro.rarity || null
            quotes.set(hit.id, { priceMxn, rarity, label, tcgUsd: sheet.tcgUsd, cmEur: sheet.cmEur, variantId: sheet.id, current: true })
            continue
          }
        }
        const base = baseQuote(match)
        const marketUsd = base.tcgUsd ?? previous?.tcgUsd ?? null
        const variantId = base.tcgUsd != null ? base.variantId : (previous?.variantId ?? null)
        // El EUR guardado es de su variante; no se mezcla con el USD de otra.
        const cmEur = !variantId || !previous?.variantId || previous.variantId === variantId ? (previous?.cmEur ?? null) : null
        const priceMxn = quoteFromUsd(marketUsd, cmEur, match?.rarity || previous?.rarity || '', langOf(hit.id), fx)
        if (priceMxn == null && !label) continue
        quotes.set(hit.id, {
          priceMxn: priceMxn ?? previous?.priceMxn ?? null,
          rarity: match?.rarity?.trim() || previous?.rarity || null,
          label,
          tcgUsd: marketUsd,
          cmEur,
          variantId,
        })
      }
      onProgress(new Map(quotes))
    } catch {
      // El lote por carta cubre lo que el set no pudo cotizar.
    }
  })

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
          langOf(hit.id),
          fx,
        )
        if (priceMxn == null) return
        quotes.set(hit.id, {
          priceMxn,
          rarity: quotes.get(hit.id)?.rarity ?? null,
          tcgUsd: preferred?.tcgUsd ?? null,
          cmEur: preferred?.cmEur ?? null,
          variantId: preferred?.id ?? null,
        })
      } catch {
        // La carta queda sin precio si la API no responde.
      }
    })
    onProgress(new Map(quotes))
  }

  return quotes
}
