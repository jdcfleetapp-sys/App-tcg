import { safeGetItem, safeSetItem } from '@kardexia/shared/lib/storage'
import type { CardCondition, CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { useSyncExternalStore } from 'react'

export type TradeSide = 'give' | 'receive'

export type TradeLine = {
  id: string
  cardId: string
  name: string
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
  intercambio: number | null
}

type TradeState = { give: TradeLine[]; receive: TradeLine[] }

const KEY = 'app-tcg.trade.v1'
const EMPTY: TradeState = { give: [], receive: [] }
let state: TradeState = EMPTY
const listeners = new Set<() => void>()

function commit(next: TradeState) {
  state = next
  safeSetItem(KEY, JSON.stringify(next))
  for (const listener of listeners) listener()
}

export function loadTrade() {
  try {
    const parsed = JSON.parse(safeGetItem(KEY) ?? '') as TradeState
    if (Array.isArray(parsed?.give) && Array.isArray(parsed?.receive)) state = { give: parsed.give, receive: parsed.receive }
  } catch {
    state = EMPTY
  }
  for (const listener of listeners) listener()
}

export function useTrade(): TradeState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => state,
  )
}

export function addTradeLine(side: TradeSide, line: Omit<TradeLine, 'id' | 'quantity'> & { quantity?: number }) {
  const quantity = Math.max(1, line.quantity ?? 1)
  const current = state[side]
  const same = current.find((item) => item.cardId === line.cardId && item.language === line.language && item.condition === line.condition && item.variant === line.variant)
  const next = same
    ? current.map((item) => (item.id === same.id ? { ...item, quantity: item.quantity + quantity } : item))
    : [...current, { ...line, id: `${line.cardId}:${line.language}:${line.condition}:${line.variant}:${Date.now()}`, quantity }]
  commit({ ...state, [side]: next })
}

export function setTradeQuantity(side: TradeSide, id: string, quantity: number) {
  commit({ ...state, [side]: state[side].map((item) => (item.id === id ? { ...item, quantity: Math.max(1, quantity) } : item)).filter((item) => item.quantity > 0) })
}

export function removeTradeLine(side: TradeSide, id: string) {
  commit({ ...state, [side]: state[side].filter((item) => item.id !== id) })
}

export function clearTrade() {
  commit(EMPTY)
}
