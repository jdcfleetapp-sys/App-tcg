import type { CardCondition, CardLanguage, DisplayCurrency } from '../engine/priceEngine'
import { isDisplayCurrency } from './fx'
import { supabase } from '../lib/supabase'
import { listingPhotosFrom, type ListingPhotoAsset } from './mediaStorage'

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
    photos: listingPhotosFrom(row.photos),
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
  if (error.code === '23514' || error.code === '22P02') {
    return new Error('Revisa los datos: alguno no tiene el formato esperado.')
  }
  if (error.code === 'PGRST202' || error.code === 'PGRST205' || error.message.includes('schema cache')) {
    return new Error('El historial de cambios no está disponible por ahora. Inténtalo más tarde.')
  }
  return new Error(error.message)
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

/**
 * Guarda el intercambio y ajusta la carpeta en una sola transacción: si algo falla no queda nada a medias.
 * Repetir el mismo `tradeId` es seguro: la base reconoce el que ya guardó y no vuelve a descontar.
 */
export async function closeTrade(tradeId: string, input: CloseTradeInput): Promise<CloseTradeResult> {
  if (input.items.length === 0) throw new Error('Agrega al menos una carta.')
  const { data, error } = await supabase.rpc('complete_trade', {
    p_trade: {
      id: tradeId,
      counterparty_name: input.counterpartyName,
      give_percent: input.givePercent,
      receive_percent: input.receivePercent,
      give_total_mxn: input.giveTotalMxn,
      receive_total_mxn: input.receiveTotalMxn,
      cash_diff_mxn: input.cashDiffMxn,
      currency_display: input.currencyDisplay,
      notes: input.notes,
      synced_binder_id: input.syncedBinderId,
      items: input.items.map((item) => ({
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
    },
  })
  if (error) throw error.code ? failure(error) : new Error('No pude confirmar si se guardó. Inténtalo otra vez: no se va a duplicar.')
  const row = (data ?? {}) as { trade_id?: unknown; give_not_in_binder?: unknown }
  return { tradeId: String(row.trade_id ?? tradeId), giveNotInBinder: asNumber(row.give_not_in_binder) ?? 0 }
}
