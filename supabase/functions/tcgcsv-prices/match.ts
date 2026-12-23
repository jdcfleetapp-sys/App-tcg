export type TcgcsvGroup = {
  groupId: number
  name: string
  abbreviation?: string
}

export type TcgcsvProduct = {
  productId: number
  name: string
  cleanName?: string
  imageUrl?: string
  extendedData?: { name?: string; displayName?: string; value?: string }[]
}

export type TcgcsvPrice = {
  productId: number
  subTypeName?: string
  marketPrice?: number | null
  midPrice?: number | null
  lowPrice?: number | null
  highPrice?: number | null
}

export type TcgcsvVariant = {
  key: string
  label: string
  marketUsd: number | null
}

export type GroupCatalog = {
  group: TcgcsvGroup
  products: TcgcsvProduct[]
  prices: TcgcsvPrice[]
}

const VARIANT_ORDER = [
  'normal',
  'holofoil',
  'reverse-holofoil',
  'unlimited',
  'unlimitedHolofoil',
  'shadowlessHolofoil',
  'shadowless',
  '1stEdition',
  '1stEditionHolofoil',
]

export function foldName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function looseName(value: string): string {
  return foldName(value).replace(/\band\b/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Quita el código de serie de TCGplayer (`SV08:`, `EX `, `XY - `) y deja el nombre del set. */
function groupCore(name: string): string {
  return name
    .replace(/^[A-Za-z]{1,6}\d{0,2}(?:\.\d+)?:\s+/, '')
    .replace(/^(?:SM|XY|DP|BW|HGSS|EX|PL|POP|ME|SV|SWSH)\s+-\s+/i, '')
    .replace(/^(?:EX|HGSS|PL|POP)\s+/i, '')
}

function scoreGroup(setNameEn: string, groupName: string): number {
  const wanted = foldName(setNameEn)
  const wantedLoose = looseName(setNameEn)
  if (!wanted) return 0

  const full = foldName(groupName)
  const core = foldName(groupCore(groupName))
  const fullLoose = looseName(groupName)
  const coreLoose = looseName(groupCore(groupName))

  if (full === wanted || core === wanted) return 100
  if (fullLoose === wantedLoose || coreLoose === wantedLoose) return 96
  if (core === `${wanted} base set` || coreLoose === `${wantedLoose} base set`) return 90
  if (wanted === `${core} base set` || wantedLoose === `${coreLoose} base set`) return 88
  if (wanted === 'sun and moon' && full === 'sm base set') return 90
  if (wanted === 'xy' && full === 'xy base set') return 90

  const genericTail = wanted === 'base set' || wanted === 'base'
  if (
    !genericTail &&
    wanted.length >= 3 &&
    !core.startsWith(wanted) &&
    (core.endsWith(` ${wanted}`) || coreLoose.endsWith(` ${wantedLoose}`))
  ) {
    return 80
  }
  return 0
}

function isVintageBase(setId: string, setNameEn: string): boolean {
  return setId.trim().toLowerCase() === 'base1' || foldName(setNameEn) === 'base set'
}

export function matchGroups(setId: string, setNameEn: string, groups: TcgcsvGroup[]): TcgcsvGroup[] {
  const scored = groups
    .map((group) => ({ group, score: scoreGroup(setNameEn, group.name) }))
    .filter((row) => row.score > 0)

  let chosen: TcgcsvGroup[] = []
  if (scored.length > 0) {
    const best = Math.max(...scored.map((row) => row.score))
    chosen = scored.filter((row) => row.score === best).map((row) => row.group)
    if (chosen.length > 1) {
      const shortest = Math.min(...chosen.map((group) => group.name.length))
      const tight = chosen.filter((group) => group.name.length === shortest)
      chosen = tight.length === 1 ? tight : []
    }
  }

  if (!isVintageBase(setId, setNameEn)) return chosen

  if (chosen.length === 0) {
    const base = groups.find((group) => foldName(group.name) === 'base set')
    if (base) chosen = [base]
  }
  const shadow = groups.find((group) => foldName(group.name) === 'base set shadowless')
  if (shadow && !chosen.some((group) => group.groupId === shadow.groupId)) {
    chosen = [...chosen, shadow]
  }
  return chosen
}

const LOOSE_STOP = new Set(['the', 'and', 'of', 'pokemon', 'tcg', 'cards', 'card', 'anniversary', 'celebration'])

export function keywordsOf(value: string): string[] {
  const tokens = foldName(value)
    .split(' ')
    .filter((token) => (token.length >= 3 || /^\d/.test(token)) && !LOOSE_STOP.has(token))
  return [...new Set(tokens)]
}

function groupPrefix(name: string): string {
  const match = /^([a-z0-9]+):/i.exec(name.trim())
  return match?.[1]?.toLowerCase() ?? ''
}

/** TCGdex usa `swshp` / `xyp`; TCGCSV nombra esos grupos distinto y a veces comparte la abreviatura `PR`. */
const PROMO_GROUP_NAMES: Record<string, string> = {
  swshp: 'SWSH: Sword & Shield Promo Cards',
  xyp: 'XY Promos',
  bwp: 'Black and White Promos',
  hgssp: 'HGSS Promos',
  dpp: 'Diamond and Pearl Promos',
  basep: 'WoTC Promo',
  np: 'Nintendo Promos',
}

function groupByPromoAlias(setId: string, groups: TcgcsvGroup[]): TcgcsvGroup | null {
  const wanted = PROMO_GROUP_NAMES[setId.trim().toLowerCase()]
  if (!wanted) return null
  const folded = foldName(wanted)
  return groups.find((group) => foldName(group.name) === folded) ?? null
}

/** Grupo de TCGCSV por código (`me06`, `mep`) o por palabras (`30th` + `classic`, `delta` + `reign`). */
export function matchImageGroup(setId: string, setNameEn: string, aliases: string[], groups: TcgcsvGroup[]): TcgcsvGroup | null {
  const promo = groupByPromoAlias(setId, groups)
  if (promo) return promo

  const exact = matchGroups(setId, setNameEn, groups)
  if (exact.length === 1) return exact[0]

  const code = setId.trim().toLowerCase()
  const compact = code.replace(/[^a-z0-9]/g, '')
  const byCode = groups.filter((group) => {
    const abbr = (group.abbreviation ?? '').trim().toLowerCase()
    const prefix = groupPrefix(group.name)
    return (abbr !== '' && (abbr === code || abbr === compact)) || (prefix !== '' && (prefix === code || prefix === compact))
  })
  if (byCode.length === 1) return byCode[0]

  const phrases = [setNameEn, ...aliases]
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .sort((left, right) => keywordsOf(right).length - keywordsOf(left).length)

  for (const phrase of phrases) {
    const keys = keywordsOf(phrase)
    if (keys.length < 2) continue
    const hits = groups.filter((group) => {
      const tokens = new Set(foldName(group.name).split(' '))
      return keys.every((key) => tokens.has(key))
    })
    if (hits.length === 1) return hits[0]
  }

  return exact[0] ?? byCode[0] ?? null
}

/** Grupo para portada o fotos: abreviatura o código, y después palabras del nombre. */
export function matchMediaGroup(setCode: string, setNameEn: string, groups: TcgcsvGroup[]): TcgcsvGroup | null {
  const promo = groupByPromoAlias(setCode, groups)
  if (promo) return promo

  const code = setCode.trim().toLowerCase()
  const compact = code.replace(/[^a-z0-9]/g, '')
  const byCode = groups.filter((group) => {
    const abbr = (group.abbreviation ?? '').trim().toLowerCase()
    const prefix = groupPrefix(group.name)
    return (abbr !== '' && (abbr === code || abbr === compact)) || (prefix !== '' && (prefix === code || prefix === compact))
  })
  if (byCode.length === 1) return byCode[0]

  const exact = matchGroups(setCode, setNameEn, groups)
  if (exact.length === 1) return exact[0]

  const keys = keywordsOf(setNameEn)
  if (keys.length >= 2) {
    const hits = groups.filter((group) => {
      const tokens = new Set(foldName(group.name).split(' '))
      return keys.every((key) => tokens.has(key))
    })
    if (hits.length === 1) return hits[0]
  }

  return null
}

const SEALED_NAME = /\b(booster|box|pack|elite trainer|etb|tin|bundle|blister|collection|deck|case|display|sleeves|binder)\b/

function httpsImage(product: TcgcsvProduct): string | null {
  const image = product.imageUrl?.trim() ?? ''
  return image.startsWith('https://') ? image : null
}

function isSealedProduct(product: TcgcsvProduct): boolean {
  if (productNumber(product)) return false
  return SEALED_NAME.test(foldName(product.name))
}

function coverRank(name: string): number {
  const folded = foldName(name)
  if (/\bbooster pack\b/.test(folded) && !/\bcode\b/.test(folded)) return 3
  if (/\bbooster box\b/.test(folded)) return 2
  if (/\belite trainer box\b/.test(folded) || /\betb\b/.test(folded)) return 1
  return 0
}

function setCoverRank(name: string): number {
  const folded = foldName(name)
  if (/\bcode\b/.test(folded)) return 0
  if (/\bbooster box\b/.test(folded)) return 5
  if (/\bbooster pack\b/.test(folded)) return 4
  if (/\belite trainer box\b/.test(folded) || /\betb\b/.test(folded)) return 2
  return 0
}

/** Portada de un set: booster box, booster pack o la carta de número más alto. */
export function pickSetCover(products: TcgcsvProduct[]): string | null {
  let bestUrl: string | null = null
  let bestRank = 0
  for (const product of products) {
    const image = httpsImage(product)
    if (!image) continue
    const rank = setCoverRank(product.name)
    if (rank > bestRank) {
      bestRank = rank
      bestUrl = image
    }
  }
  if (bestUrl) return bestUrl

  let cardUrl: string | null = null
  let bestNumber = -1
  for (const product of products) {
    if (isSealedProduct(product)) continue
    const image = httpsImage(product)
    if (!image) continue
    const raw = productNumber(product)
    const head = raw?.split('/')[0]?.trim() ?? ''
    const numeric = /^\d+$/.test(head) ? Number(head) : 0
    if (!cardUrl || numeric >= bestNumber) {
      bestNumber = numeric
      cardUrl = image
    }
  }
  return cardUrl
}

export function mediaFromProducts(products: TcgcsvProduct[]): {
  coverImageUrl: string | null
  cardImages: { byNumber: Record<string, string>; byName: Record<string, string> }
} {
  let coverImageUrl: string | null = null
  let coverScore = 0
  for (const product of products) {
    const image = httpsImage(product)
    if (!image) continue
    const rank = coverRank(product.name)
    if (rank > coverScore) {
      coverScore = rank
      coverImageUrl = image
    }
  }

  const cards = products.filter((product) => !isSealedProduct(product) && httpsImage(product))
  if (!coverImageUrl) {
    const fallback = cards[0] ?? products.find((product) => httpsImage(product))
    coverImageUrl = fallback ? httpsImage(fallback) : null
  }

  const mapped = marketImages(cards)
  return {
    coverImageUrl,
    cardImages: { byNumber: mapped.images, byName: mapped.names },
  }
}

export function marketImages(products: TcgcsvProduct[]): { images: Record<string, string>; names: Record<string, string> } {
  const rows = products.flatMap((product) => {
    const image = product.imageUrl?.trim() ?? ''
    if (!image.startsWith('https://')) return []
    return [{ raw: productNumber(product), image, name: product.name }]
  })

  const denoms = new Map<string, number>()
  for (const row of rows) {
    if (!row.raw?.includes('/')) continue
    const denom = row.raw.split('/')[1]?.trim() ?? ''
    if (/^\d+$/.test(denom)) denoms.set(denom, (denoms.get(denom) ?? 0) + 1)
  }
  let mode = ''
  let modeCount = 0
  for (const [denom, count] of denoms) {
    if (count > modeCount) {
      mode = denom
      modeCount = count
    }
  }
  const numbered = rows.filter((row) => row.raw)
  const bare = numbered.filter((row) => row.raw && !row.raw.includes('/')).length
  const sharedDenom = modeCount >= Math.ceil(numbered.length * 0.6)
  const useNumbers = numbered.length > 0 && (sharedDenom || bare >= Math.ceil(numbered.length * 0.6))

  const images: Record<string, string> = {}
  if (useNumbers) {
    const assign = (row: { raw: string | null; image: string }, allowOtherDenom: boolean) => {
      const denom = row.raw!.includes('/') ? (row.raw!.split('/')[1]?.trim() ?? '') : ''
      if (!allowOtherDenom && sharedDenom && denom && denom !== mode) return
      const key = normalizeCollector(row.raw!)
      if (!key || images[key]) return
      images[key] = row.image
    }
    for (const row of numbered) assign(row, false)
    // Secretos con otro denominador (`R/RGB`, `168/161`) conservan su foto si el número no choca.
    for (const row of numbered) assign(row, true)
  }

  const names: Record<string, string> = {}
  const seen = new Set<string>()
  const ambiguous = new Set<string>()
  const claim = (key: string, image: string) => {
    if (!key) return
    if (ambiguous.has(key)) return
    if (seen.has(key) && names[key] !== image) {
      ambiguous.add(key)
      delete names[key]
      return
    }
    seen.add(key)
    names[key] = image
  }
  for (const row of rows) {
    const key = productNameKey(row.name)
    if (!key) continue
    claim(key, row.image)
    const shorter = key.replace(/\s+lv x$/, '')
    if (shorter !== key) claim(shorter, row.image)
    const unnumbered = key.replace(/\s+\d{1,3}[a-z]?$/, '')
    if (unnumbered !== key && unnumbered.length >= 3) claim(unnumbered, row.image)
  }
  return { images, names }
}

export type SetQuote = {
  number: string
  name: string
  label?: string
  marketUsd: number | null
  rarity: string
  /** Acabados que TCGplayer lista para la carta, cada uno con su precio o null. */
  variants: TcgcsvVariant[]
}

function productRarity(product: TcgcsvProduct): string {
  for (const field of product.extendedData ?? []) {
    const label = `${field.name ?? ''} ${field.displayName ?? ''}`.toLowerCase()
    if (!label.includes('rarity')) continue
    if (typeof field.value === 'string' && field.value.trim()) return field.value.trim()
  }
  return ''
}

function marketForProduct(rows: TcgcsvPrice[]): number | null {
  const normal = rows.find((row) => foldName(row.subTypeName ?? '') === 'normal')
  const ordered = normal ? [normal, ...rows.filter((row) => row !== normal)] : rows
  for (const row of ordered) {
    const market = marketUsdOf(row)
    if (market != null) return market
  }
  return null
}

function pricesById(catalog: GroupCatalog): Map<number, TcgcsvPrice[]> {
  const map = new Map<number, TcgcsvPrice[]>()
  for (const price of catalog.prices) {
    const list = map.get(price.productId) ?? []
    list.push(price)
    map.set(price.productId, list)
  }
  return map
}

function subtypeRows(groupName: string, prices: TcgcsvPrice[]): SubtypeRow[] {
  return prices.flatMap((price) => {
    const subTypeName = price.subTypeName?.trim()
    return subTypeName ? [{ groupName, subTypeName, marketUsd: marketUsdOf(price) }] : []
  })
}

/**
 * Una fila por carta del grupo, con el precio Normal cuando existe y el detalle por acabado.
 * `extras` son grupos hermanos con las mismas cartas (Base Set Shadowless).
 */
export function setQuotes(catalog: GroupCatalog, extras: GroupCatalog[] = []): SetQuote[] {
  const pricesByProduct = pricesById(catalog)
  const siblings = new Map<string, SubtypeRow[]>()
  for (const extra of extras) {
    const prices = pricesById(extra)
    for (const product of extra.products) {
      const raw = productNumber(product)
      if (!raw) continue
      const key = `${normalizeCollector(raw)}|${productNameKey(product.name)}`
      const rows = siblings.get(key) ?? []
      rows.push(...subtypeRows(extra.group.name, prices.get(product.productId) ?? []))
      siblings.set(key, rows)
    }
  }
  const quotes: SetQuote[] = []
  for (const product of catalog.products) {
    const raw = productNumber(product)
    if (!raw) continue
    const number = normalizeCollector(raw)
    const name = productNameKey(product.name)
    const prices = pricesByProduct.get(product.productId) ?? []
    quotes.push({
      number,
      name,
      label: product.name.trim(),
      marketUsd: marketForProduct(prices),
      rarity: productRarity(product),
      variants: variantsFromRows([
        ...subtypeRows(catalog.group.name, prices),
        ...(siblings.get(`${number}|${name}`) ?? []),
      ]),
    })
  }
  return quotes
}

export function productNameKey(value: string): string {
  const halves = value.replace(/\((top|bottom)\)/gi, ' $1 ')
  return foldName(halves.replace(/\([^)]*\)/g, ' '))
}

export function normalizeCollector(value: string): string {
  const head = value.split('/')[0]?.trim() ?? ''
  if (/^\d+$/.test(head)) return String(Number(head))
  return head.toLowerCase()
}

function positive(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value) : value
  if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric <= 0) return null
  return numeric
}

function sameCollectorNumber(value: string, localId: string): boolean {
  const left = value.split('/')[0]?.trim() ?? ''
  const wanted = localId.trim()
  if (!left || !wanted) return false
  if (left.toLowerCase() === wanted.toLowerCase()) return true
  if (/^\d+$/.test(left) && /^\d+$/.test(wanted)) return Number(left) === Number(wanted)
  return false
}

function productNumber(product: TcgcsvProduct): string | null {
  for (const field of product.extendedData ?? []) {
    const label = `${field.name ?? ''} ${field.displayName ?? ''}`.toLowerCase()
    if (!label.includes('number')) continue
    if (typeof field.value === 'string' && field.value.trim()) return field.value.trim()
  }
  return null
}

function sameCardName(product: TcgcsvProduct, cardNameEn: string): boolean {
  const wanted = foldName(cardNameEn)
  if (!wanted) return false
  const names = [product.cleanName, product.name].filter((value): value is string => Boolean(value?.trim()))
  return names.some((value) => foldName(value) === wanted)
}

/** TCGplayer pone 100000 en low/mid/high cuando no hay mercado. No es un precio real. */
function marketUsdOf(row: TcgcsvPrice): number | null {
  const market = positive(row.marketPrice)
  if (market != null) return market
  if (row.lowPrice === 100000 && row.midPrice === 100000 && row.highPrice === 100000) return null
  return positive(row.midPrice)
}

function variantRank(key: string): number {
  const index = VARIANT_ORDER.indexOf(key)
  return index === -1 ? VARIANT_ORDER.length : index
}

function subtypePriority(subtype: string, key: string): number {
  if (key === 'shadowlessHolofoil' && subtype === 'holofoil') return 3
  if (subtype === 'unlimited holofoil') return 2
  if (subtype === 'holofoil') return 1
  return 0
}

function mapSubtype(
  groupName: string,
  subTypeName: string,
  hasFirst: boolean,
  hasShadowless: boolean,
): { key: string; label: string } {
  const subtype = foldName(subTypeName)
  const shadowGroup = foldName(groupName) === 'base set shadowless'

  // En el grupo Shadowless, "Unlimited Holofoil" es el holo sin 1ª edición (el feed no usa "Holofoil").
  if (shadowGroup && (subtype === 'holofoil' || subtype === 'unlimited holofoil')) {
    return { key: 'shadowlessHolofoil', label: 'Shadowless Holo' }
  }
  if (shadowGroup && subtype === 'unlimited') return { key: 'shadowless', label: 'Shadowless' }
  if (subtype === '1st edition holofoil') return { key: '1stEditionHolofoil', label: '1ª Edición Holo' }
  if (subtype === '1st edition') return { key: '1stEdition', label: '1ª Edición' }
  if (subtype === 'reverse holofoil') return { key: 'reverse-holofoil', label: 'Reverse Holo' }
  if (subtype === 'normal') return { key: 'normal', label: 'Normal' }
  if (subtype === 'holofoil' || subtype === 'unlimited holofoil') {
    if (hasFirst || hasShadowless) return { key: 'unlimitedHolofoil', label: 'Ilimitada Holo' }
    return { key: 'holofoil', label: 'Holo' }
  }
  if (subtype === 'unlimited') return { key: 'unlimited', label: 'Ilimitada' }

  const label = subTypeName.trim() || 'Normal'
  return { key: label, label }
}

type SubtypeRow = { groupName: string; subTypeName: string; marketUsd: number | null }

export function variantsFromCatalogs(
  localId: string,
  cardNameEn: string,
  catalogs: GroupCatalog[],
): TcgcsvVariant[] {
  const raw: SubtypeRow[] = []

  for (const catalog of catalogs) {
    const products = catalog.products.filter(
      (product) => {
        const number = productNumber(product)
        return number != null && sameCollectorNumber(number, localId) && sameCardName(product, cardNameEn)
      },
    )
    if (products.length === 0) continue
    const ids = new Set(products.map((product) => product.productId))
    for (const price of catalog.prices) {
      if (!ids.has(price.productId)) continue
      const subTypeName = price.subTypeName?.trim()
      if (!subTypeName) continue
      raw.push({ groupName: catalog.group.name, subTypeName, marketUsd: marketUsdOf(price) })
    }
  }

  return variantsFromRows(raw)
}

function variantsFromRows(raw: SubtypeRow[]): TcgcsvVariant[] {
  const hasFirst = raw.some((row) => foldName(row.subTypeName).startsWith('1st edition'))
  const hasShadowless = raw.some((row) => foldName(row.groupName) === 'base set shadowless')
  const byKey = new Map<string, TcgcsvVariant & { priority: number }>()

  for (const row of raw) {
    const mapped = mapSubtype(row.groupName, row.subTypeName, hasFirst, hasShadowless)
    const priority = subtypePriority(foldName(row.subTypeName), mapped.key)
    const current = byKey.get(mapped.key)
    if (current?.marketUsd != null && row.marketUsd == null) continue
    if (current && current.marketUsd != null && row.marketUsd != null && current.priority >= priority) continue
    if (current && current.marketUsd == null && row.marketUsd == null && current.priority >= priority) continue
    byKey.set(mapped.key, { key: mapped.key, label: mapped.label, marketUsd: row.marketUsd, priority })
  }

  return [...byKey.values()]
    .sort((a, b) => variantRank(a.key) - variantRank(b.key) || a.key.localeCompare(b.key))
    .map(({ key, label, marketUsd }) => ({ key, label, marketUsd }))
}
