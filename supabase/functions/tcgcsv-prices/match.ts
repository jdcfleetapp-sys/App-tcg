export type TcgcsvGroup = {
  groupId: number
  name: string
}

export type TcgcsvProduct = {
  productId: number
  name: string
  cleanName?: string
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

export function variantsFromCatalogs(
  localId: string,
  cardNameEn: string,
  catalogs: GroupCatalog[],
): TcgcsvVariant[] {
  const raw: { groupName: string; subTypeName: string; marketUsd: number | null }[] = []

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
