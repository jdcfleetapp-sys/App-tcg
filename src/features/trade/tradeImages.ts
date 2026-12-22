import type { CardLanguage } from '../../engine/priceEngine'
import { cardImageFromTcgcsv, loadSetCardImages } from '../../services/sets'
import { getCardDetail, searchCards, searchJapaneseCards, type CardHit } from '../../services/tcgdex'

export type TradeImages = {
  imageUrl: string | null
  imageFallbackUrl: string | null
}

export function pickTradeImages(...urls: Array<string | null | undefined>): TradeImages {
  const unique: string[] = []
  for (const url of urls) {
    const next = url?.trim()
    if (!next || unique.includes(next)) continue
    unique.push(next)
  }
  return {
    imageUrl: unique[0] ?? null,
    imageFallbackUrl: unique[1] ?? null,
  }
}

function sameName(lineName: string, ...candidates: Array<string | null | undefined>): boolean {
  const wanted = lineName.trim().toLowerCase()
  if (!wanted) return false
  return candidates.some((name) => name?.trim().toLowerCase() === wanted)
}

function hitImages(hit: CardHit): TradeImages {
  return pickTradeImages(hit.imageMarket, hit.imageUrl, hit.imageFallbackUrl, hit.imageEn, hit.imageEs)
}

export async function attachTradeSearchImages(hits: CardHit[], language: CardLanguage): Promise<CardHit[]> {
  if (hits.length === 0) return hits
  const next = hits.map((hit) => ({ ...hit }))
  const bySet = new Map<string, CardHit[]>()
  for (const hit of next) {
    const list = bySet.get(hit.setId) ?? []
    list.push(hit)
    bySet.set(hit.setId, list)
  }
  const market = language === 'JP' ? 'jp' : 'western'
  await Promise.all(
    [...bySet.entries()].map(async ([setId, setHits]) => {
      const setName = setHits.find((hit) => hit.setNameEn)?.setNameEn || setHits[0]?.setName || setId
      try {
        const images = await loadSetCardImages(setId, setName, market)
        for (const hit of setHits) {
          const found = cardImageFromTcgcsv(
            {
              id: hit.id,
              localId: hit.localId,
              name: hit.name,
              nameEn: hit.nameEn,
              numberLabel: hit.numberLabel,
              imageEs: hit.imageEs,
              imageEn: hit.imageEn,
              imageMarket: hit.imageMarket ?? null,
              imageFromApi: Boolean(hit.imageUrl),
            },
            images,
          )
          if (!found) continue
          hit.imageMarket = found
          const classic = hit.setId === '30th-c' || hit.id.startsWith('30th-c-')
          const rgb = hit.setId === '30th' && !/^\d+$/.test((hit.localId || '').trim())
          if (!hit.imageUrl || classic || rgb) hit.imageUrl = found
        }
      } catch {
        // La fila sigue con el arte de TCGdex si el set no trae foto de mercado.
      }
    }),
  )
  return next
}

export async function resolveTradeLineImages(line: {
  cardId: string
  name: string
  numberLabel: string
  localId: string
  language: CardLanguage
}): Promise<TradeImages | null> {
  try {
    const detail = await getCardDetail(line.cardId)
    if (sameName(line.name, detail.nameEn, detail.nameEs, detail.nameJa)) {
      const images = pickTradeImages(detail.imageUrl, detail.imageFallbackUrl)
      const brokenClassic = /30th-c/i.test(line.cardId) && Boolean(images.imageUrl && /assets\.tcgdex\.net/i.test(images.imageUrl))
      if (images.imageUrl && !brokenClassic) return images
    }
  } catch {
    // Si el id no responde, se busca por el nombre visible de la carta.
  }

  try {
    const hits =
      line.language === 'JP' ? await searchJapaneseCards(line.name) : await searchCards(line.name, null, line.language)
    const enriched = await attachTradeSearchImages(hits, line.language)
    const named = enriched.filter((hit) => sameName(line.name, hit.name, hit.nameEn, hit.nameEs, hit.nameJa))
    const setKey = line.cardId.replace(/^ja:/, '').split('-')[0]
    const numbered =
      named.find(
        (hit) =>
          hit.numberLabel === line.numberLabel ||
          hit.localId === line.localId ||
          hit.localId === line.numberLabel ||
          Boolean(line.localId && hit.numberLabel.startsWith(`${line.localId}/`)),
      ) ??
      named.find((hit) => setKey && hit.id.replace(/^ja:/, '').startsWith(`${setKey}-`)) ??
      named[0]
    if (!numbered) return null
    const images = hitImages(numbered)
    return images.imageUrl ? images : null
  } catch {
    return null
  }
}
