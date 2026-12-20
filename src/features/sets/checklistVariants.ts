import { fetchWithTimeout } from '../../lib/fetchWithTimeout'
import { supabase } from '../../lib/supabase'
import { parseStoredVariants, type VariantFlags } from '../../services/cardVariants'
import type { SetCard } from '../../services/sets'

export type ChecklistVariantCard = {
  localId: string
  name: string
  nameEn?: string
  rarity?: string | null
  reverse?: boolean | null
  holo?: boolean | null
  normal?: boolean | null
  variantIds?: string[] | null
}

export type ChecklistVariantMeta = {
  rarity: string | null
  reverse: boolean | null
  holo: boolean | null
  normal: boolean | null
  variantIds: string[]
}

const CONCURRENCY = 7
const UNIQUE_RARITY =
  /double rare|ultra rare|illustration|special illustration|hyper|ace spec|shiny|secret|full art|radiant|amazing|promo|rare holo (?:ex|v|vmax|vstar|gx)|holo rare (?:ex|v|vmax|vstar|gx)/i
const UNIQUE_NAME = /\s(?:ex|v|vmax|vstar|gx)$/i
const RARE_HOLO = /rare holo|holo rare|rara holo/i

export function getChecklistVariants(card: ChecklistVariantCard, setOfficialCount: number | null): string[] {
  const reverse = reverseFromMeta(card)
  const hasReverse = reverse ?? !isUniquePrint(card, setOfficialCount)
  if (!hasReverse) return ['Tengo']
  const rareHolo = card.holo === true || RARE_HOLO.test(card.rarity ?? '')
  return [rareHolo ? 'Holo' : 'Normal', 'Reverse']
}

export async function loadChecklistVariantMeta(cards: SetCard[]): Promise<Map<string, ChecklistVariantMeta>> {
  const meta = new Map<string, ChecklistVariantMeta>()
  try {
    const { data } = await supabase
      .from('card_prices_cache')
      .select('card_id, rarity, variants_pricing')
      .in(
        'card_id',
        cards.map((card) => card.id),
      )
    for (const row of data ?? []) {
      const stored = parseStoredVariants(row.variants_pricing)
      const variantIds = stored ? [...new Set([...stored.declared, ...stored.variants.map((item) => item.id)])] : []
      meta.set(row.card_id, {
        rarity: typeof row.rarity === 'string' ? row.rarity : null,
        reverse: variantIds.length > 0 ? variantIds.some((id) => /reverse/i.test(id)) : null,
        holo: variantIds.length > 0 ? variantIds.some((id) => /holo/i.test(id) && !/reverse/i.test(id)) : null,
        normal: variantIds.length > 0 ? variantIds.includes('normal') : null,
        variantIds,
      })
    }
  } catch {
    // El PDF y la carpeta siguen con TCGdex o con las reglas de rareza.
  }

  for (let start = 0; start < cards.length; start += CONCURRENCY) {
    const batch = cards.slice(start, start + CONCURRENCY)
    await Promise.all(
      batch.map(async (card) => {
        const remote = await fetchTcgdexVariants(card.id)
        if (!remote) return
        const current = meta.get(card.id)
        meta.set(card.id, {
          rarity: remote.rarity || current?.rarity || null,
          reverse: remote.reverse,
          holo: remote.holo,
          normal: remote.normal,
          variantIds: remote.variantIds,
        })
      }),
    )
    await pause()
  }

  return meta
}

async function fetchTcgdexVariants(cardId: string): Promise<ChecklistVariantMeta | null> {
  try {
    const response = await fetchWithTimeout(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(cardId)}`)
    if (!response.ok) return null
    const body = (await response.json()) as { rarity?: unknown; variants?: VariantFlags | null }
    const flags = body.variants
    if (!flags || typeof flags !== 'object') return null
    const variantIds: string[] = []
    if (flags.normal) variantIds.push('normal')
    if (flags.holo) variantIds.push('holofoil')
    if (flags.reverse) variantIds.push('reverse-holofoil')
    return {
      rarity: typeof body.rarity === 'string' ? body.rarity : null,
      reverse: flags.reverse === true,
      holo: flags.holo === true,
      normal: flags.normal === true,
      variantIds,
    }
  } catch {
    return null
  }
}

function reverseFromMeta(card: ChecklistVariantCard): boolean | null {
  if (card.reverse === true || card.reverse === false) return card.reverse
  const ids = card.variantIds ?? []
  if (ids.length === 0) return null
  return ids.some((id) => /reverse/i.test(id))
}

function isUniquePrint(card: ChecklistVariantCard, setOfficialCount: number | null): boolean {
  const numeric = Number.parseInt(card.localId, 10)
  if (setOfficialCount != null && Number.isFinite(numeric) && numeric > setOfficialCount) return true
  const rarity = card.rarity ?? ''
  if (UNIQUE_RARITY.test(rarity)) return true
  return UNIQUE_NAME.test(card.name.trim()) || UNIQUE_NAME.test((card.nameEn ?? '').trim())
}

function pause(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0)
  })
}
