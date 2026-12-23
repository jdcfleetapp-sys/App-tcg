import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import {
  getChecklistVariants,
  loadChecklistVariantMeta,
  type ChecklistVariantCard,
  type ChecklistVariantMeta,
} from '../sets/checklistVariants'
import { preferredVariant, type CardVariantPrice } from '../../services/cardVariants'
import { getSetCards, loadSetQuotes, quoteForCard, type CatalogSet, type SetCard } from '../../services/sets'
import type { NewBinderCard } from '../../services/binders'
import { persistSetCatalog } from './binderCatalog'

export type SetBinderMode = 'base' | 'master'

const RARE_HOLO = /rare holo|holo rare|rara holo/i

export function suggestedSetBinderName(set: CatalogSet, mode: SetBinderMode, language: CardLanguage): string {
  const title = language === 'EN' ? set.nameEn || set.nameLatam : set.nameLatam || set.nameEn
  return `${title} — ${mode === 'base' ? 'Base Set' : 'Master Set'}`.slice(0, 80)
}

export function isOfficialSetCard(card: SetCard, officialCount: number | null): boolean {
  if (officialCount == null || officialCount <= 0) return true
  const localId = card.localId.trim()
  if (!/^\d+$/.test(localId)) return false
  const numeric = Number.parseInt(localId, 10)
  return Number.isFinite(numeric) && numeric <= officialCount
}

export function binderVariantsForCard(
  card: ChecklistVariantCard,
  officialCount: number | null,
  mode: SetBinderMode,
  real: CardVariantPrice[] = [],
): string[] {
  if (mode === 'base') return [preferredVariant(real)?.id ?? 'normal']
  // Lo que lista la fuente de precios manda; las reglas de rareza cubren solo lo que no conoce.
  if (real.length > 0) return real.map((variant) => variant.id)
  const checks = getChecklistVariants(card, officialCount)
  if (checks.includes('Reverse')) {
    return [checks.includes('Holo') ? 'holofoil' : 'normal', 'reverse-holofoil']
  }
  const holo = card.holo === true || RARE_HOLO.test(card.rarity ?? '')
  return [holo ? 'holofoil' : 'normal']
}

function variantCard(card: SetCard, meta: ChecklistVariantMeta | undefined): ChecklistVariantCard {
  return {
    localId: card.localId,
    name: card.name,
    nameEn: card.nameEn,
    rarity: meta?.rarity ?? null,
    reverse: meta?.reverse ?? null,
    holo: meta?.holo ?? null,
    normal: meta?.normal ?? null,
    variantIds: meta?.variantIds ?? null,
  }
}

export async function buildSetBinderCards(input: {
  binderId: string
  set: CatalogSet
  mode: SetBinderMode
  language: CardLanguage
  condition: CardCondition
  onProgress: (label: string, done: number, total: number) => void
}): Promise<NewBinderCard[]> {
  input.onProgress('Leyendo expansión', 0, 1)
  const { cards } = await getSetCards(input.set.id, {
    nameEn: input.set.nameEn,
    searchTerms: input.set.searchTerms,
  })
  const selected =
    input.mode === 'base' ? cards.filter((card) => isOfficialSetCard(card, input.set.cardCountOfficial)) : cards
  if (selected.length === 0) throw new Error('Esta expansión no tiene cartas para precargar.')
  const setName = input.language === 'EN' ? input.set.nameEn || input.set.nameLatam : input.set.nameLatam || input.set.nameEn
  input.onProgress('Guardando catálogo', 0, 1)
  await persistSetCatalog(setName, selected)
  input.onProgress('Guardando catálogo', 1, 1)

  const quotes = await loadSetQuotes(input.set.id, input.set.nameEn)
  const real = new Map(selected.map((card) => [card.id, quoteForCard(card, quotes)?.variants ?? []]))
  let meta = new Map<string, ChecklistVariantMeta>()
  if (input.mode === 'master') {
    input.onProgress('Preparando variantes', 0, selected.length)
    meta = await loadChecklistVariantMeta(selected.filter((card) => !real.get(card.id)?.length))
    input.onProgress('Preparando variantes', selected.length, selected.length)
  }

  const rows: NewBinderCard[] = []
  for (const card of selected) {
    const info = variantCard(card, meta.get(card.id))
    for (const variant of binderVariantsForCard(info, input.set.cardCountOfficial, input.mode, real.get(card.id))) {
      rows.push({
        binderId: input.binderId,
        cardId: card.id,
        language: input.language,
        condition: input.condition,
        variant,
        quantity: 1,
        pricePaidMxn: null,
      })
    }
  }
  return rows
}
