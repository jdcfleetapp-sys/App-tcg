import { listBinderCardsForBinders, type BinderRow } from './binders.ts'
import { loadBinderQuoteState, needsPrice, priceBinderCards, refreshMissingBinderPrices, sumBinderLines } from './binderPricing.ts'
import type { FolderPreview } from './folderPreviewCache.ts'

/** Lo ya listo no regresa a «cargando» cuando llega una lectura parcial. */
export function mergeFolderPreviews(
  current: Map<string, FolderPreview> | null,
  incoming: Map<string, FolderPreview>,
): Map<string, FolderPreview> {
  if (!current) return incoming
  const merged = new Map(incoming)
  for (const [id, preview] of current) {
    const next = merged.get(id)
    if (preview.ready && next && !next.ready) merged.set(id, preview)
  }
  return merged
}

/** Valor, copias y hasta cuatro portadas (las más valiosas con foto primero) de una carpeta. */
export function previewFromLines(
  cards: FolderPreview['cards'],
  lines: ReturnType<typeof priceBinderCards>,
  ready: boolean,
): FolderPreview {
  const ranked = [...lines].sort((left, right) => (right.intercambio ?? 0) * right.quantity - (left.intercambio ?? 0) * left.quantity)
  const pictured = ranked.filter((line) => Boolean(line.imageUrl))
  const rest = ranked.filter((line) => !line.imageUrl)
  const seen = new Set<string>()
  const thumbs: FolderPreview['thumbs'] = []
  for (const line of [...pictured, ...rest]) {
    if (seen.has(line.cardId)) continue
    seen.add(line.cardId)
    thumbs.push({
      cardId: line.cardId,
      name: line.name,
      imageUrl: line.imageUrl,
      number: line.numberLabel,
      language: line.language,
    })
    if (thumbs.length === 4) break
  }
  const totals = sumBinderLines(lines)
  return {
    cards,
    quantity: totals.quantity,
    value: totals.intercambio,
    ready,
    thumbs,
  }
}

/** Primero con lo guardado (`onPartial`); si faltan precios los pide y devuelve la versión final. */
export async function loadFolderPreviews(
  binders: BinderRow[],
  onPartial: (previews: Map<string, FolderPreview>) => void,
): Promise<Map<string, FolderPreview>> {
  const cards = await listBinderCardsForBinders(binders.map((binder) => binder.id))
  const byBinder = new Map<string, FolderPreview['cards']>()
  for (const card of cards) {
    const list = byBinder.get(card.binder_id) ?? []
    list.push(card)
    byBinder.set(card.binder_id, list)
  }

  const cardIds = [...new Set(cards.map((card) => card.card_id))]
  let state = await loadBinderQuoteState(cardIds)
  const first = new Map<string, FolderPreview>()
  for (const binder of binders) {
    const rows = byBinder.get(binder.id) ?? []
    const lines = priceBinderCards(rows, state)
    first.set(binder.id, previewFromLines(rows, lines, rows.length === 0))
  }

  const needsRefresh = cards.some((card) =>
    needsPrice(card, state.cache.get(card.card_id), state.variants.get(card.card_id) ?? []),
  )
  if (!needsRefresh) {
    for (const [id, preview] of first) first.set(id, { ...preview, ready: true })
  }
  onPartial(first)
  if (needsRefresh) {
    state = await refreshMissingBinderPrices(cards, state)
  }

  const done = new Map<string, FolderPreview>()
  for (const binder of binders) {
    const rows = byBinder.get(binder.id) ?? []
    done.set(binder.id, previewFromLines(rows, priceBinderCards(rows, state), true))
  }
  return done
}
