import { supabase } from '../../lib/supabase'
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
} from '../../services/sets'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { loadPriceCache, type CachePrice } from '../../services/binders'

export type CatalogIdentity = {
  nameEn: string
  nameEs: string | null
  setName: string | null
  localId: string | null
  imageUrl: string | null
}

const CATALOG_BATCH = 80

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
    imageUrl: catalogImage(card),
  }
}

function needsIdentity(cardId: string, row: CachePrice | undefined): boolean {
  if (!row) return true
  const named = !isRawCardLabel(row.name_es, cardId) || !isRawCardLabel(row.name_en, cardId)
  if (setIdFromCard(cardId) === '30th-c' && (!row.image_url || isTcgdexImage(row.image_url))) return true
  return !named || !row.image_url || !row.local_id
}

async function persistCatalogRows(rows: { cardId: string; identity: CatalogIdentity; existing?: CachePrice }[]): Promise<void> {
  const { data } = await supabase.auth.getSession()
  if (!data.session || rows.length === 0) return

  for (let start = 0; start < rows.length; start += CATALOG_BATCH) {
    const batch = rows.slice(start, start + CATALOG_BATCH)
    const inserts = batch
      .filter((row) => !row.existing)
      .map((row) => ({
        card_id: row.cardId,
        name_en: row.identity.nameEn,
        name_es: row.identity.nameEs,
        set_name: row.identity.setName,
        local_id: row.identity.localId,
        image_url: row.identity.imageUrl,
      }))
    if (inserts.length > 0) {
      const { error } = await supabase.from('card_prices_cache').upsert(inserts, { onConflict: 'card_id' })
      if (error && error.code !== '42501') throw new Error(error.message)
    }

    await Promise.all(
      batch
        .filter((row) => row.existing)
        .map(async (row) => {
          const patch: Record<string, string | null> = {}
          if (isRawCardLabel(row.existing?.name_en, row.cardId) && !isRawCardLabel(row.identity.nameEn, row.cardId)) {
            patch.name_en = row.identity.nameEn
          }
          if (isRawCardLabel(row.existing?.name_es, row.cardId) && row.identity.nameEs) patch.name_es = row.identity.nameEs
          if (!row.existing?.set_name && row.identity.setName) patch.set_name = row.identity.setName
          if (!row.existing?.local_id && row.identity.localId) patch.local_id = row.identity.localId
          if (
            row.identity.imageUrl &&
            (!row.existing?.image_url ||
              (isTcgdexImage(row.existing.image_url) && !isTcgdexImage(row.identity.imageUrl)))
          ) {
            patch.image_url = row.identity.imageUrl
          }
          if (Object.keys(patch).length === 0) return
          const { error } = await supabase.from('card_prices_cache').update(patch).eq('card_id', row.cardId)
          if (error && error.code !== '42501') throw new Error(error.message)
        }),
    )
  }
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
            id: cardId,
            localId,
            name: identity?.nameEs || row?.name_es || cardId,
            nameEn: identity?.nameEn || row?.name_en || cardId,
            numberLabel: localId,
            imageEs: null,
            imageEn: null,
            imageMarket: null,
            imageFromApi: false,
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
        void persistResolvedCardImage({
          cardId,
          nameEn: identity?.nameEn || row?.name_en || cardId,
          nameEs: identity?.nameEs ?? row?.name_es ?? null,
          setName: identity?.setName ?? row?.set_name ?? null,
          localId,
          imageUrl: market,
        }).catch(() => undefined)
      }
    } catch {
      // La carpeta sigue con la URL guardada si el mapa de TCGCSV no responde.
    }
  }
}

export async function persistSetCatalog(setName: string, cards: SetCard[]): Promise<Map<string, CatalogIdentity>> {
  const identities = new Map<string, CatalogIdentity>()
  for (const card of cards) identities.set(card.id, identityFromSetCard(card, setName))
  try {
    const existing = await loadPriceCache(cards.map((card) => card.id))
    await persistCatalogRows(
      cards.map((card) => ({
        cardId: card.id,
        identity: identities.get(card.id)!,
        existing: existing.get(card.id),
      })),
    )
  } catch {
    // La carpeta sigue con el catálogo en memoria si el caché no se pudo escribir.
  }
  return identities
}

export async function hydrateBinderCatalog(cardIds: string[]): Promise<Map<string, CatalogIdentity>> {
  const unique = [...new Set(cardIds.filter(Boolean))]
  const identities = new Map<string, CatalogIdentity>()
  if (unique.length === 0) return identities

  const cache = await loadPriceCache(unique)
  const missing = unique.filter((cardId) => needsIdentity(cardId, cache.get(cardId)))
  if (missing.length === 0) return identities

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
      const selected = cards.filter((card) => wanted.has(card.id))
      const saved = await persistSetCatalog(setNames.get(key) || setId, selected)
      for (const [cardId, identity] of saved) identities.set(cardId, identity)
    } catch {
      // Si una expansión no responde, el resto de la carpeta sigue hidratándose.
    }
  }
  return identities
}

export async function persistResolvedCardImage(input: {
  cardId: string
  nameEn: string
  nameEs: string | null
  setName: string | null
  localId: string | null
  imageUrl: string | null
}): Promise<void> {
  const imageUrl = input.imageUrl?.trim() ?? ''
  if (!input.cardId || !imageUrl.startsWith('https://')) return
  const { data } = await supabase.auth.getSession()
  if (!data.session) return
  const existing = await loadPriceCache([input.cardId])
  const row = existing.get(input.cardId)
  if (!row) {
    const { error } = await supabase.from('card_prices_cache').upsert(
      {
        card_id: input.cardId,
        name_en: input.nameEn || input.cardId,
        name_es: input.nameEs,
        set_name: input.setName,
        local_id: input.localId,
        image_url: imageUrl,
      },
      { onConflict: 'card_id' },
    )
    if (error && error.code !== '42501') throw new Error(error.message)
    return
  }
  if (row.image_url === imageUrl) return
  if (row.image_url && !isTcgdexImage(row.image_url) && isTcgdexImage(imageUrl)) return
  const { error } = await supabase.from('card_prices_cache').update({ image_url: imageUrl }).eq('card_id', input.cardId)
  if (error && error.code !== '42501') throw new Error(error.message)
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
