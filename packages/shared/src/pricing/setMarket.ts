/**
 * Cruce de una carta de TCGdex con precios y fotos de TCGCSV. Sin red ni cliente de Supabase:
 * lo usan el navegador y las Edge Functions (`refresh-prices`), por eso importa con extensión.
 */
import { mergeMarketPrices, preferredVariant, sortVariants, type CardVariantPrice } from './cardVariants.ts'

/** Lo que hace falta de una carta para encontrarla en TCGCSV. */
export type MarketCard = {
  localId: string
  name: string
  nameEn: string
  numberLabel: string
}

export type TcgcsvCardImages = {
  byNumber: Record<string, string>
  byName: Record<string, string>
}

export type SetQuote = {
  number: string
  name: string
  label?: string
  marketUsd: number | null
  rarity: string
  /** Acabados reales de la carta. Falta si la función todavía responde sin el detalle. */
  variants?: CardVariantPrice[]
}

function readQuoteVariants(value: unknown): CardVariantPrice[] {
  if (!Array.isArray(value)) return []
  return sortVariants(
    value.flatMap((row) => {
      const item = row as { key?: unknown; marketUsd?: unknown } | null
      if (typeof item?.key !== 'string' || !item.key.trim()) return []
      const usd = item.marketUsd
      return [{ id: item.key.trim(), tcgUsd: typeof usd === 'number' && Number.isFinite(usd) && usd > 0 ? usd : null, cmEur: null }]
    }),
  )
}

/** Variante de referencia de una carta del set y su precio en USD. */
export function baseQuote(quote: SetQuote | null): { variantId: string | null; tcgUsd: number | null } {
  const base = preferredVariant(quote?.variants ?? [])
  return base ? { variantId: base.id, tcgUsd: base.tcgUsd } : { variantId: null, tcgUsd: quote?.marketUsd ?? null }
}

/** USD del set con el EUR de Cardmarket, unidos igual que en la ficha. */
export function sheetVariants(match: SetQuote | null, european: CardVariantPrice[]): CardVariantPrice[] {
  if (match?.variants?.length) return mergeMarketPrices(match.variants, european)
  // Un precio sin acabado solo sirve cuando la carta tiene una única variante.
  if (match?.marketUsd == null || european.length > 1) return european
  return mergeMarketPrices([{ id: european[0]?.id ?? 'normal', tcgUsd: match.marketUsd }], european)
}

/** Filas de `tcgcsv-prices` en modo `quotes`, ya comprobadas. */
export function readSetQuotes(rows: unknown[]): SetQuote[] {
  return rows.flatMap((row) => {
    if (!row || typeof row !== 'object') return []
    const item = row as { number?: unknown; name?: unknown; label?: unknown; marketUsd?: unknown; rarity?: unknown; variants?: unknown }
    const number = typeof item.number === 'string' ? item.number : ''
    const name = typeof item.name === 'string' ? item.name : ''
    if (!number && !name) return []
    const marketUsd = typeof item.marketUsd === 'number' && Number.isFinite(item.marketUsd) && item.marketUsd > 0 ? item.marketUsd : null
    const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : undefined
    const variants = readQuoteVariants(item.variants)
    return [
      {
        number,
        name,
        label,
        marketUsd,
        rarity: typeof item.rarity === 'string' ? item.rarity : '',
        ...(variants.length > 0 ? { variants } : {}),
      },
    ]
  })
}

export function quoteForCard(card: MarketCard, quotes: SetQuote[]): SetQuote | null {
  const number = normalizeCollector(card.localId)
  const name = marketNameKey(card.nameEn || card.name)
  const byNumber = quotes.filter((quote) => quote.number === number)
  const sameName = byNumber.filter((quote) => quote.name === name || quote.name.startsWith(`${name} `))
  // `Squirtle (Poke Ball Pattern)` comparte número con `Squirtle`: gana el producto sin paréntesis.
  const named = sameName.find((quote) => !quote.label?.includes('(')) ?? sameName[0]
  if (named) return named
  if (byNumber.length === 1) return byNumber[0]
  const byName = quotes.filter((quote) => quote.name === name || quote.name.replace(/\s+\d{1,3}[a-z]?$/, '') === name)
  if (byName.length === 1) return byName[0]
  return byName.find((quote) => quote.marketUsd != null) ?? null
}

export function cardImageFromTcgcsv(card: MarketCard, maps: TcgcsvCardImages): string | null {
  const numberKey = normalizeCollector(card.localId)
  const byNumber = maps.byNumber[numberKey]
  if (typeof byNumber === 'string' && byNumber.startsWith('https://')) return byNumber
  const labelKey = normalizeCollector(card.numberLabel)
  if (labelKey && labelKey !== numberKey) {
    const byLabel = maps.byNumber[labelKey]
    if (typeof byLabel === 'string' && byLabel.startsWith('https://')) return byLabel
  }
  const named = imageByNameAndNumber(card, maps)
  if (named) return named
  // Celebrations Classic: TCGdex la numera CC002 y TCGplayer con el número original (4/102). El nombre no se repite en el set.
  if (/^cc\d+$/i.test(card.localId.trim())) {
    const name = marketNameKey(card.nameEn || card.name)
    return [name, `${name} star`].map((key) => maps.byName[key]).find((url) => url?.startsWith('https://')) ?? null
  }
  // Las Mew RGB (`B`/`G`/`R`) no deben heredar la foto del Mew genérico del mismo set.
  if (!/^\d+$/.test(card.localId.trim())) return null
  const byName = maps.byName[marketNameKey(card.nameEn || card.name)]
  if (typeof byName === 'string' && byName.startsWith('https://')) return byName
  return null
}

function imageByNameAndNumber(card: MarketCard, maps: TcgcsvCardImages): string | null {
  const wantedName = marketNameKey(card.nameEn || card.name)
  const wantedNumber = normalizeCollector(card.localId)
  if (!wantedName || !wantedNumber) return null
  const local = card.localId.trim().toLowerCase()
  const padded = /^\d+$/.test(card.localId.trim()) ? String(Number(card.localId)).padStart(3, '0') : local
  const prefixes = [`${wantedName} ${wantedNumber}`, `${wantedName} ${local}`, `${wantedName} ${padded}`]
  const hits = Object.entries(maps.byName).filter(([key, url]) => {
    if (typeof url !== 'string' || !url.startsWith('https://')) return false
    return prefixes.some((prefix) => key === prefix || key.startsWith(`${prefix} `))
  })
  return hits[0]?.[1] ?? null
}

export function stringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [key, url] of Object.entries(value as Record<string, unknown>)) {
    if (typeof url === 'string' && url.startsWith('https://')) out[key] = url
  }
  return out
}

export function marketNameKey(value: string): string {
  return value
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function normalizeCollector(value: string): string {
  const head = value.split('/')[0]?.trim() ?? ''
  if (/^\d+$/.test(head)) return String(Number(head))
  return head.toLowerCase()
}
