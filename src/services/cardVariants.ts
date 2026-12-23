export type CardVariantPrice = {
  id: string
  tcgUsd: number | null
  cmEur: number | null
}

export type VariantFlags = {
  firstEdition?: boolean
  holo?: boolean
  normal?: boolean
  reverse?: boolean
  wPromo?: boolean
}

export type VariantSource = {
  variants?: VariantFlags | null
  pricing?: {
    cardmarket?: Record<string, unknown> | null
    tcgplayer?: Record<string, unknown> | null
  } | null
  variants_detailed?: { pricing?: VariantSource['pricing'] }[] | null
}

const ORDER = [
  'normal',
  'holofoil',
  'reverse-holofoil',
  'unlimited',
  'unlimitedHolofoil',
  'shadowlessHolofoil',
  'shadowless',
  '1stEdition',
  '1stEditionHolofoil',
  'wPromo',
]

const LABELS: Record<string, string> = {
  normal: 'Normal',
  holofoil: 'Holo',
  'reverse-holofoil': 'Reverse Holo',
  unlimited: 'Ilimitada',
  unlimitedHolofoil: 'Ilimitada Holo',
  shadowlessHolofoil: 'Shadowless Holo',
  shadowless: 'Shadowless',
  '1stEdition': '1ª Edición',
  '1stEditionHolofoil': '1ª Edición Holo',
  wPromo: 'Promo',
}

const HOLO_IDS = new Set([
  'holofoil',
  'reverse-holofoil',
  'unlimitedHolofoil',
  'shadowlessHolofoil',
  '1stEditionHolofoil',
])
const TCG_SKIP = new Set(['unit', 'updated', 'productId', 'idProduct'])
const CM_SKIP = new Set(['unit', 'updated', 'idProduct', 'idproduct', 'id'])
const CM_WINDOWS = ['trend', 'avg', 'low', 'avg1', 'avg7', 'avg30']

const DECLARED: Record<keyof VariantFlags, string> = {
  normal: 'normal',
  holo: 'holofoil',
  reverse: 'reverse-holofoil',
  firstEdition: '1stEditionHolofoil',
  wPromo: 'wPromo',
}

function positive(value: unknown): number | null {
  const numeric = typeof value === 'string' ? Number(value) : value
  if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric <= 0) return null
  return numeric
}

export function canonicalVariantId(key: string): string {
  const folded = key.replace(/[\s_-]/g, '').toLowerCase()
  const first = folded.includes('1st') || folded.includes('firstedition')
  const shadowless = folded.includes('shadowless')
  const unlimited = folded.includes('unlimited')
  const reverse = folded.includes('reverse')
  const holo = folded.includes('holo')
  if (shadowless && holo) return 'shadowlessHolofoil'
  if (shadowless) return 'shadowless'
  if (first && holo) return '1stEditionHolofoil'
  if (first) return '1stEdition'
  if (unlimited && holo) return 'unlimitedHolofoil'
  if (unlimited) return 'unlimited'
  if (reverse) return 'reverse-holofoil'
  if (holo || folded === 'holofoil') return 'holofoil'
  if (folded === 'normal') return 'normal'
  if (folded === 'wpromo' || folded === 'promo') return 'wPromo'
  return key
}

export function variantLabel(id: string): string {
  return LABELS[id] ?? id
}

function hasPrice(variant: CardVariantPrice): boolean {
  return variant.tcgUsd != null || variant.cmEur != null
}

/** Variante base: Normal si tiene precio, después la primera con precio. */
export function preferredVariant(variants: CardVariantPrice[]): CardVariantPrice | null {
  return (
    variants.find((variant) => variant.id === 'normal' && hasPrice(variant)) ??
    variants.find(hasPrice) ??
    variants.find((variant) => variant.id === 'normal') ??
    variants[0] ??
    null
  )
}

/** La misma impresión según la fuente: TCGdex dice Holo donde TCGplayer dice Ilimitada Holo. */
const TWIN: Record<string, string> = {
  holofoil: 'unlimitedHolofoil',
  unlimitedHolofoil: 'holofoil',
  normal: 'unlimited',
  unlimited: 'normal',
}

/**
 * Variante real de un registro guardado. `normal` era el valor por defecto, así que en una carta sin
 * Normal apunta a su variante base. Cualquier otra que no exista devuelve null: queda sin precio.
 */
export function resolveVariant(stored: string, variants: CardVariantPrice[]): CardVariantPrice | null {
  const id = stored.trim() || 'normal'
  return (
    variants.find((variant) => variant.id === id) ??
    variants.find((variant) => variant.id === TWIN[id]) ??
    (id === 'normal' ? preferredVariant(variants) : null)
  )
}

export function resolveVariantId(stored: string, variants: CardVariantPrice[]): string {
  return resolveVariant(stored, variants)?.id ?? (stored.trim() || 'normal')
}

/** `Squirtle · Reverse Holo`. Los registros sin variante explícita (`normal`) dejan solo el nombre. */
export function nameWithVariant(name: string, variantId: string | null | undefined): string {
  return variantId && variantId !== 'normal' ? `${name} · ${variantLabel(variantId)}` : name
}

/**
 * Cardmarket publica dos series por carta: la impresión principal y la foil. Cada una va a una sola
 * variante; las demás quedan sin EUR en lugar de repetir el de otra.
 */
function splitEur(ids: string[], standard: number | null, foil: number | null): Map<string, number> {
  const foils = ids.filter((id) => HOLO_IDS.has(id))
  const plain = ids.find((id) => !HOLO_IDS.has(id))
  const foilId = foils.includes('reverse-holofoil') ? 'reverse-holofoil' : foils[0]
  const mainId = plain ?? foils.find((id) => id !== foilId) ?? (foil == null ? foilId : undefined)
  const out = new Map<string, number>()
  if (foilId && foil != null) out.set(foilId, foil)
  if (mainId && standard != null) out.set(mainId, standard)
  return out
}

/** Une los USD de TCGplayer con los EUR ya leídos de Cardmarket, sin repetir un EUR en dos variantes. */
export function mergeMarketPrices(
  rows: { id: string; tcgUsd: number | null }[],
  european: CardVariantPrice[],
): CardVariantPrice[] {
  const eur = (id: string) => european.find((variant) => variant.id === id)?.cmEur ?? null
  const has = (id: string) => rows.some((row) => row.id === id)
  const onlyRow = rows.length === 1
  // Carta sin Normal cuyas dos series llegaron como Normal y Holo: son la Holo y su Reverse.
  const shifted =
    !has('normal') && has('holofoil') && has('reverse-holofoil') && eur('normal') != null && eur('reverse-holofoil') == null
  return sortVariants(
    rows.map(({ id, tcgUsd }) => {
      const twin = TWIN[id]
      if (shifted && id === 'holofoil') return { id, tcgUsd, cmEur: eur('normal') }
      if (shifted && id === 'reverse-holofoil') return { id, tcgUsd, cmEur: eur('holofoil') }
      let cmEur = eur(id) ?? (twin && !has(twin) ? eur(twin) : null)
      // Sin acabado declarado, la serie foil de Cardmarket llega como Holo y puede ser la Reverse.
      if (cmEur == null && id === 'reverse-holofoil' && !has('holofoil') && !has('unlimitedHolofoil')) {
        cmEur = eur('holofoil')
      }
      if (cmEur == null && onlyRow && european.length === 1) cmEur = european[0].cmEur
      return { id, tcgUsd, cmEur }
    }),
  )
}

export function sortVariants(variants: CardVariantPrice[]): CardVariantPrice[] {
  return [...variants].sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id))
}

function rank(id: string): number {
  const index = ORDER.indexOf(id)
  return index === -1 ? ORDER.length : index
}

function readUsd(value: unknown): number | null {
  if (typeof value === 'number' || typeof value === 'string') return positive(value)
  if (!value || typeof value !== 'object') return null
  const point = value as { marketPrice?: unknown; midPrice?: unknown }
  return positive(point.marketPrice) ?? positive(point.midPrice)
}

function pricingsOf(card: VariantSource | null | undefined) {
  if (!card) return []
  if (card.pricing) return [card.pricing]
  return (card.variants_detailed ?? [])
    .map((row) => row.pricing)
    .filter((pricing): pricing is NonNullable<typeof pricing> => pricing != null)
}

function pickWindow(market: Record<string, unknown>, holo: boolean): number | null {
  for (const key of CM_WINDOWS) {
    const price = positive(market[holo ? `${key}-holo` : key])
    if (price != null) return price
  }
  return null
}

function cmBucket(key: string): 'standard' | 'holo' | 'named' | 'skip' {
  const lower = key.toLowerCase()
  if (CM_SKIP.has(lower)) return 'skip'
  if (CM_WINDOWS.includes(lower)) return 'standard'
  if (lower.endsWith('-holo') && CM_WINDOWS.includes(lower.slice(0, -5))) return 'holo'
  return 'named'
}

function fromCard(card: VariantSource | null | undefined): CardVariantPrice[] {
  const tcg = new Map<string, number>()
  const namedEur = new Map<string, number>()
  let standard: number | null = null
  let holo: number | null = null

  for (const pricing of pricingsOf(card)) {
    const player = pricing.tcgplayer
    if (player) {
      for (const [key, value] of Object.entries(player)) {
        if (TCG_SKIP.has(key)) continue
        const price = readUsd(value)
        if (price == null) continue
        const id = canonicalVariantId(key)
        if (!tcg.has(id)) tcg.set(id, price)
      }
    }
    const market = pricing.cardmarket
    if (!market) continue
    standard = standard ?? pickWindow(market, false)
    holo = holo ?? pickWindow(market, true)
    for (const [key, value] of Object.entries(market)) {
      if (cmBucket(key) !== 'named') continue
      const price = positive(value)
      if (price == null) continue
      const id = canonicalVariantId(key)
      if (!namedEur.has(id)) namedEur.set(id, price)
    }
  }

  if (tcg.size === 0 && namedEur.size === 0) {
    const rows: CardVariantPrice[] = []
    if (standard != null) rows.push({ id: 'normal', tcgUsd: null, cmEur: standard })
    if (holo != null) rows.push({ id: 'holofoil', tcgUsd: null, cmEur: holo })
    return rows
  }

  const ids = [...new Set<string>([...tcg.keys(), ...namedEur.keys()])].sort((a, b) => rank(a) - rank(b))
  const eur = splitEur(ids, standard, holo)
  return sortVariants(
    ids.map((id) => ({
      id,
      tcgUsd: tcg.get(id) ?? null,
      cmEur: namedEur.get(id) ?? eur.get(id) ?? null,
    })),
  )
}

export function extractVariantPrices(
  english: VariantSource | null | undefined,
  spanish: VariantSource | null | undefined,
): CardVariantPrice[] {
  const fromEnglish = fromCard(english)
  if (fromEnglish.length > 0) return fromEnglish
  return fromCard(spanish)
}

export function declaredVariantIds(
  english: VariantSource | null | undefined,
  spanish: VariantSource | null | undefined,
): string[] {
  const ids = new Set<string>()
  for (const source of [english, spanish]) {
    const flags = source?.variants
    if (!flags) continue
    for (const key of Object.keys(DECLARED) as (keyof VariantFlags)[]) {
      if (flags[key] === true) ids.add(DECLARED[key])
    }
  }
  return [...ids].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

/** Variante a la que pertenece el precio suelto del caché, si coincide con alguna guardada. */
export function variantOfPrice(stored: unknown, tcgUsd: number | null, cmEur: number | null): string | null {
  const variants = parseStoredVariants(stored)?.variants ?? []
  const same = (variant: CardVariantPrice) => (tcgUsd != null ? variant.tcgUsd === tcgUsd : variant.cmEur === cmEur)
  if (tcgUsd == null && cmEur == null) return null
  const base = preferredVariant(variants)
  return base && same(base) ? base.id : (variants.find(same)?.id ?? null)
}

export function parseStoredVariants(value: unknown): { variants: CardVariantPrice[]; declared: string[] } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as { variants?: unknown; declared?: unknown }
  if (!record.variants || typeof record.variants !== 'object' || Array.isArray(record.variants)) return null

  const variants: CardVariantPrice[] = []
  for (const [id, raw] of Object.entries(record.variants)) {
    if (!id.trim() || !raw || typeof raw !== 'object') return null
    const item = raw as { tcgUsd?: unknown; cmEur?: unknown }
    const tcgUsd = item.tcgUsd == null ? null : positive(item.tcgUsd)
    const cmEur = item.cmEur == null ? null : positive(item.cmEur)
    if (item.tcgUsd != null && tcgUsd == null) return null
    if (item.cmEur != null && cmEur == null) return null
    variants.push({ id, tcgUsd, cmEur })
  }

  const declared = Array.isArray(record.declared)
    ? record.declared.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []

  return { variants: sortVariants(variants), declared }
}
