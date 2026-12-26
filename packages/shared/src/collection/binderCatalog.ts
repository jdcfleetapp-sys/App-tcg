import {
  cardImageFromTcgcsv,
  cardImageSources,
  getJapaneseSetCards,
  getSetCards,
  listJapaneseSetSeries,
  listSetSeries,
  loadSetCardImages,
  setIdFromCard,
  type SetCard,
} from '../catalog/sets.ts'
import { isJapaneseCardId } from '../catalog/cardLanguage.ts'
import { loadPriceCache, type CachePrice } from './binders.ts'
import { requestPriceRefresh } from '../pricing/refreshPrices.ts'

export type CatalogIdentity = {
  nameEn: string
  nameEs: string | null
  setName: string | null
  localId: string | null
  /** Como viene impreso, con el total del set (`084/103`). Solo si se leyó del catálogo. */
  numberLabel?: string | null
  imageUrl: string | null
}

export function isRawCardLabel(value: string | null | undefined, cardId: string): boolean {
  const trimmed = value?.trim() ?? ''
  if (!trimmed) return true
  if (trimmed.toLowerCase() === cardId.toLowerCase()) return true
  return /^[a-z0-9.]+-\d+[a-z]?$/i.test(trimmed)
}

export function localIdFromCardId(cardId: string): string {
  const raw = cardId.startsWith('ja:') ? cardId.slice(3) : cardId
  const dash = raw.lastIndexOf('-')
  return dash >= 0 ? raw.slice(dash + 1) : raw
}

function isTcgdexImage(url: string | null | undefined): boolean {
  return Boolean(url && /assets\.tcgdex\.net/i.test(url))
}

function catalogImage(card: SetCard): string | null {
  const setId = setIdFromCard(card.id)
  if (card.imageMarket && (!card.imageFromApi || setId === '30th-c')) return card.imageMarket
  const base = card.imageEs || card.imageEn
  if (base && card.imageFromApi) return `${base.replace(/\/+$/, '')}/high.webp`
  return card.imageMarket || cardImageSources(card, 'ES-LATAM')[0] || null
}

function identityFromSetCard(card: SetCard, setName: string): CatalogIdentity {
  const nameEs = card.name && !isRawCardLabel(card.name, card.id) ? card.name : null
  const nameEn = card.nameEn && !isRawCardLabel(card.nameEn, card.id) ? card.nameEn : nameEs || card.id
  return {
    nameEn,
    nameEs,
    setName: setName || null,
    localId: card.localId || localIdFromCardId(card.id),
    numberLabel: card.numberLabel || null,
    imageUrl: catalogImage(card),
  }
}

function needsIdentity(cardId: string, row: CachePrice | undefined): boolean {
  if (!row) return true
  const named = !isRawCardLabel(row.name_es, cardId) || !isRawCardLabel(row.name_en, cardId)
  if (setIdFromCard(cardId) === '30th-c' && (!row.image_url || isTcgdexImage(row.image_url))) return true
  return !named || !row.image_url || !row.local_id
}

export async function fillMarketImages(
  cardIds: string[],
  identities: Map<string, CatalogIdentity>,
  cache: Map<string, CachePrice>,
): Promise<void> {
  const pending = cardIds.filter((cardId) => {
    const identity = identities.get(cardId)
    const url = identity?.imageUrl || cache.get(cardId)?.image_url || null
    return setIdFromCard(cardId) === '30th-c' || !url
  })
  if (pending.length === 0) return

  const bySet = new Map<string, { market: 'jp' | 'western'; ids: string[] }>()
  for (const cardId of pending) {
    const setId = setIdFromCard(cardId)
    const market = isJapaneseCardId(cardId) ? 'jp' : 'western'
    const key = `${market}:${setId}`
    const current = bySet.get(key) ?? { market, ids: [] }
    current.ids.push(cardId)
    bySet.set(key, current)
  }

  let setNames = new Map<string, string>()
  try {
    const [western, japanese] = await Promise.all([listSetSeries(), listJapaneseSetSeries().catch(() => [])])
    setNames = new Map([
      ...western.flatMap((serie) => serie.sets.map((set) => [`western:${set.id}`, set.nameEn || set.nameLatam] as const)),
      ...japanese.flatMap((serie) => serie.sets.map((set) => [`jp:${set.id}`, set.nameEn || set.nameLatam] as const)),
    ])
  } catch {
    setNames = new Map()
  }

  for (const [key, group] of bySet) {
    const setId = key.slice(key.indexOf(':') + 1)
    try {
      const maps = await loadSetCardImages(setId, setNames.get(key) || setId, group.market)
      const ids = group.ids
      for (const cardId of ids) {
        const row = cache.get(cardId)
        const identity = identities.get(cardId)
        const localId = identity?.localId || row?.local_id || localIdFromCardId(cardId)
        const market = cardImageFromTcgcsv(
          {
            localId,
            name: identity?.nameEs || row?.name_es || cardId,
            nameEn: identity?.nameEn || row?.name_en || cardId,
            numberLabel: localId,
          },
          maps,
        )
        if (!market) continue
        const current = identity ?? identityFromCache(cardId, row)
        if (current) {
          identities.set(cardId, { ...current, imageUrl: market })
        } else {
          identities.set(cardId, {
            nameEn: row?.name_en || cardId,
            nameEs: row?.name_es ?? null,
            setName: row?.set_name ?? null,
            localId,
            imageUrl: market,
          })
        }
        if (row) cache.set(cardId, { ...row, image_url: market })
      }
    } catch {
      // La carpeta sigue con la URL guardada si el mapa de TCGCSV no responde.
    }
  }
}

export async function hydrateBinderCatalog(cardIds: string[]): Promise<Map<string, CatalogIdentity>> {
  const unique = [...new Set(cardIds.filter(Boolean))]
  const identities = new Map<string, CatalogIdentity>()
  if (unique.length === 0) return identities

  const cache = await loadPriceCache(unique)
  const missing = unique.filter((cardId) => needsIdentity(cardId, cache.get(cardId)))
  if (missing.length === 0) return identities
  requestPriceRefresh(missing)

  const bySet = new Map<string, { market: 'jp' | 'western'; ids: string[] }>()
  for (const cardId of missing) {
    const setId = setIdFromCard(cardId)
    const market = isJapaneseCardId(cardId) ? 'jp' : 'western'
    const key = `${market}:${setId}`
    const current = bySet.get(key) ?? { market, ids: [] }
    current.ids.push(cardId)
    bySet.set(key, current)
  }

  let setNames = new Map<string, string>()
  try {
    const [western, japanese] = await Promise.all([listSetSeries(), listJapaneseSetSeries().catch(() => [])])
    setNames = new Map([
      ...western.flatMap((serie) => serie.sets.map((set) => [`western:${set.id}`, set.nameLatam || set.nameEn] as const)),
      ...japanese.flatMap((serie) => serie.sets.map((set) => [`jp:${set.id}`, set.nameLatam || set.nameEn] as const)),
    ])
  } catch {
    setNames = new Map()
  }

  for (const [key, group] of bySet) {
    const setId = key.slice(key.indexOf(':') + 1)
    try {
      const { cards } = group.market === 'jp' ? await getJapaneseSetCards(setId) : await getSetCards(setId)
      const wanted = new Set(group.ids)
      for (const card of cards) {
        if (wanted.has(card.id)) identities.set(card.id, identityFromSetCard(card, setNames.get(key) || setId))
      }
    } catch {
      // Si una expansión no responde, el resto de la carpeta sigue hidratándose.
    }
  }
  return identities
}

export function identityFromCache(cardId: string, row: CachePrice | undefined): CatalogIdentity | null {
  if (!row) return null
  if (needsIdentity(cardId, row) && isRawCardLabel(row.name_es, cardId) && isRawCardLabel(row.name_en, cardId)) return null
  return {
    nameEn: row.name_en,
    nameEs: row.name_es,
    setName: row.set_name,
    localId: row.local_id,
    imageUrl: row.image_url,
  }
}
