import type { CardCondition, CardLanguage, DisplayCurrency } from '../engine/priceEngine'
import { isDisplayCurrency } from './fx'
import { supabase } from '../lib/supabase'
import {
  addBinderCard,
  getBinderCard,
  listBinderCardsMatching,
  setBinderCardQuantity,
} from './binders'
import type { ListingPhotoAsset } from './mediaStorage'

export type TradeItemSide = 'give' | 'receive'

export type ClosedTradeItem = {
  id: string
  side: TradeItemSide
  cardId: string
  cardName: string
  setName: string | null
  imageUrl: string | null
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  unitValueMxn: number
  photos: ListingPhotoAsset[]
}

export type ClosedTrade = {
  id: string
  counterpartyName: string | null
  givePercent: number
  receivePercent: number
  giveTotalMxn: number
  receiveTotalMxn: number
  cashDiffMxn: number
  currencyDisplay: DisplayCurrency
  notes: string | null
  syncedBinderId: string | null
  createdAt: string
  items: ClosedTradeItem[]
}

export type TradeDraftItem = {
  side: TradeItemSide
  cardId: string
  cardName: string
  setName: string | null
  imageUrl: string | null
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  unitValueMxn: number
  binderCardId: string | null
  photos: ListingPhotoAsset[]
}

export type CloseTradeInput = {
  counterpartyName: string | null
  givePercent: number
  receivePercent: number
  giveTotalMxn: number
  receiveTotalMxn: number
  cashDiffMxn: number
  currencyDisplay: DisplayCurrency
  notes: string | null
  syncedBinderId: string | null
  items: TradeDraftItem[]
}

export type CloseTradeResult = {
  tradeId: string
  giveNotInBinder: number
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value)
    return Number.isFinite(numeric) ? numeric : null
  }
  return null
}

function asLanguage(value: unknown): CardLanguage {
  if (value === 'EN' || value === 'JP') return value
  return 'ES-LATAM'
}

function asCondition(value: unknown): CardCondition {
  if (value === 'LP' || value === 'MP' || value === 'HP' || value === 'DMG') return value
  return 'NM'
}

function mapPhotos(value: unknown): ListingPhotoAsset[] {
  if (!Array.isArray(value)) return []
  const photos: ListingPhotoAsset[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const fullUrl = typeof row.fullUrl === 'string' ? row.fullUrl : ''
    const thumbUrl = typeof row.thumbUrl === 'string' ? row.thumbUrl : ''
    if (!fullUrl && !thumbUrl) continue
    photos.push({
      fullPath: typeof row.fullPath === 'string' ? row.fullPath : '',
      thumbPath: typeof row.thumbPath === 'string' ? row.thumbPath : '',
      fullUrl,
      thumbUrl,
      provider: row.provider === 'r2' ? 'r2' : 'supabase',
    })
  }
  return photos
}

function mapItem(row: Record<string, unknown>): ClosedTradeItem {
  return {
    id: String(row.id),
    side: row.side === 'receive' ? 'receive' : 'give',
    cardId: String(row.card_id),
    cardName: String(row.card_name),
    setName: typeof row.set_name === 'string' ? row.set_name : null,
    imageUrl: typeof row.image_url === 'string' ? row.image_url : null,
    language: asLanguage(row.language),
    condition: asCondition(row.condition),
    variant: typeof row.variant === 'string' && row.variant.trim() ? row.variant : 'normal',
    quantity: Math.max(1, Math.trunc(asNumber(row.quantity) ?? 1)),
    unitValueMxn: asNumber(row.unit_value_mxn) ?? 0,
    photos: mapPhotos(row.photos),
  }
}

function mapTrade(row: Record<string, unknown>): ClosedTrade {
  const embedded = Array.isArray(row.trade_items) ? row.trade_items : []
  return {
    id: String(row.id),
    counterpartyName: typeof row.counterparty_name === 'string' ? row.counterparty_name : null,
    givePercent: asNumber(row.give_percent) ?? 100,
    receivePercent: asNumber(row.receive_percent) ?? 100,
    giveTotalMxn: asNumber(row.give_total_mxn) ?? 0,
    receiveTotalMxn: asNumber(row.receive_total_mxn) ?? 0,
    cashDiffMxn: asNumber(row.cash_diff_mxn) ?? 0,
    currencyDisplay: isDisplayCurrency(row.currency_display) ? row.currency_display : 'MXN',
    notes: typeof row.notes === 'string' ? row.notes : null,
    syncedBinderId: typeof row.synced_binder_id === 'string' ? row.synced_binder_id : null,
    createdAt: String(row.created_at),
    items: embedded.map((item) => mapItem(item as Record<string, unknown>)),
  }
}

function failure(error: { message: string; code?: string }): Error {
  if (error.code === '42501') return new Error('No tienes permiso para hacer eso.')
  if (error.code === '23503') {
    return new Error('Tu perfil todavía no está listo. Cierra sesión y vuelve a entrar con Google.')
  }
  if (error.code === 'PGRST205' || error.message.includes('schema cache')) {
    return new Error('Falta aplicar la migración 007 en Supabase.')
  }
  return new Error(error.message)
}

async function consumeCopies(
  item: TradeDraftItem,
  binderId: string,
): Promise<number> {
  let remaining = item.quantity
  if (item.binderCardId) {
    const row = await getBinderCard(item.binderCardId)
    if (row) {
      const take = Math.min(row.quantity, remaining)
      await setBinderCardQuantity(row.id, row.quantity - take)
      remaining -= take
    }
  }
  if (remaining <= 0) return 0
  const matches = await listBinderCardsMatching(binderId, {
    cardId: item.cardId,
    language: item.language,
    condition: item.condition,
    variant: item.variant,
  })
  for (const row of matches) {
    if (remaining <= 0) break
    if (row.id === item.binderCardId) continue
    const take = Math.min(row.quantity, remaining)
    await setBinderCardQuantity(row.id, row.quantity - take)
    remaining -= take
  }
  return remaining
}

async function receiveCopies(item: TradeDraftItem, binderId: string): Promise<void> {
  const matches = await listBinderCardsMatching(binderId, {
    cardId: item.cardId,
    language: item.language,
    condition: item.condition,
    variant: item.variant,
  })
  const first = matches[0]
  if (first) {
    await setBinderCardQuantity(first.id, first.quantity + item.quantity)
    return
  }
  await addBinderCard({
    binderId,
    cardId: item.cardId,
    language: item.language,
    condition: item.condition,
    variant: item.variant,
    quantity: item.quantity,
    pricePaidMxn: null,
  })
}

export async function listMyTrades(): Promise<ClosedTrade[]> {
  const { data, error } = await supabase
    .from('trades')
    .select(
      `id,counterparty_name,give_percent,receive_percent,give_total_mxn,receive_total_mxn,cash_diff_mxn,currency_display,notes,synced_binder_id,created_at,
       trade_items (id,side,card_id,card_name,set_name,image_url,language,condition,variant,quantity,unit_value_mxn,photos)`,
    )
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) throw failure(error)
  return (data ?? []).map((row) => mapTrade(row as Record<string, unknown>))
}

export async function closeTrade(input: CloseTradeInput): Promise<CloseTradeResult> {
  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError) throw new Error(userError.message)
  const userId = userData.user?.id
  if (!userId) throw new Error('Inicia sesión con Google para guardar el intercambio.')
  if (input.items.length === 0) throw new Error('Agrega al menos una carta.')

  const tradeId = crypto.randomUUID()
  const { error } = await supabase.from('trades').insert({
    id: tradeId,
    user_id: userId,
    counterparty_name: input.counterpartyName,
    give_percent: input.givePercent,
    receive_percent: input.receivePercent,
    give_total_mxn: input.giveTotalMxn,
    receive_total_mxn: input.receiveTotalMxn,
    cash_diff_mxn: input.cashDiffMxn,
    currency_display: input.currencyDisplay,
    notes: input.notes,
    synced_binder_id: input.syncedBinderId,
  })
  if (error) throw failure(error)

  const { error: itemError } = await supabase.from('trade_items').insert(
    input.items.map((item) => ({
      trade_id: tradeId,
      side: item.side,
      card_id: item.cardId,
      card_name: item.cardName,
      set_name: item.setName,
      image_url: item.imageUrl,
      language: item.language,
      condition: item.condition,
      variant: item.variant.trim() || 'normal',
      quantity: item.quantity,
      unit_value_mxn: item.unitValueMxn,
      binder_card_id: item.binderCardId,
      photos: item.photos,
    })),
  )
  if (itemError) {
    await supabase.from('trades').delete().eq('id', tradeId)
    throw failure(itemError)
  }

  let giveNotInBinder = 0
  if (input.syncedBinderId) {
    try {
      for (const item of input.items) {
        if (item.side === 'give') giveNotInBinder += await consumeCopies(item, input.syncedBinderId)
        else await receiveCopies(item, input.syncedBinderId)
      }
    } catch (reason: unknown) {
      const message = reason instanceof Error ? reason.message : 'No pude actualizar la carpeta.'
      throw new Error(`El intercambio quedó guardado, pero la carpeta no se actualizó por completo. ${message}`)
    }
  }

  return { tradeId, giveNotInBinder }
}
