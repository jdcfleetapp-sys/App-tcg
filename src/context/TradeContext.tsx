import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { CardCondition, CardLanguage } from '../engine/priceEngine'
import { variantLabel } from '../services/cardVariants'
import { safeGetItem, safeSetItem } from '../lib/storage'
import type { ListingPhotoAsset } from '../services/mediaStorage'

const STORAGE_KEY = 'app-tcg.trade.v1'

export type TradeSide = 'give' | 'receive'

export type TradePhoto = ListingPhotoAsset

export type TradeLine = {
  key: string
  cardId: string
  name: string
  setName: string
  numberLabel: string
  localId: string
  variantId: string
  variantLabel: string
  language: CardLanguage
  condition: CardCondition
  quantity: number
  intercambio: number | null
  imageUrl: string | null
  imageFallbackUrl: string | null
  binderCardId: string | null
  photos: TradePhoto[]
}

type TradeDraft = Omit<TradeLine, 'key' | 'quantity' | 'setName' | 'localId' | 'binderCardId' | 'photos' | 'imageFallbackUrl'> & {
  quantity?: number
  setName?: string
  localId?: string
  binderCardId?: string | null
  photos?: TradePhoto[]
  imageFallbackUrl?: string | null
}

type TradeApi = {
  give: TradeLine[]
  receive: TradeLine[]
  givePercent: number
  receivePercent: number
  cashDiffMxn: number
  giveCashMxn: number
  receiveCashMxn: number
  cardCount: number
  pendingSide: TradeSide
  picking: boolean
  beginPick: (side: TradeSide) => void
  add: (side: TradeSide, line: TradeDraft) => void
  setQuantity: (side: TradeSide, key: string, quantity: number) => void
  setCondition: (side: TradeSide, key: string, condition: CardCondition) => void
  setVariant: (side: TradeSide, key: string, variantId: string, intercambio: number | null) => void
  fillImages: (cardId: string, imageUrl: string, imageFallbackUrl: string | null) => void
  setPercent: (side: TradeSide, percent: number) => void
  setCashDiff: (mxn: number) => void
  setCash: (side: TradeSide, mxn: number) => void
  replace: (snapshot: StoredTrade) => void
  move: (side: TradeSide, key: string) => void
  remove: (side: TradeSide, key: string) => void
  clear: () => void
}

const TradeContext = createContext<TradeApi | null>(null)

const CONDITIONS = new Set<CardCondition>(['NM', 'LP', 'MP', 'HP', 'DMG'])

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 100
  return Math.min(200, Math.max(1, Math.round(value * 100) / 100))
}

function clampCash(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 100) / 100
}

function clampPositiveCash(value: number): number {
  return Math.max(0, clampCash(value))
}

function sameLine(line: TradeLine, draft: Pick<TradeLine, 'cardId' | 'variantId' | 'language' | 'condition'>): boolean {
  return (
    line.cardId === draft.cardId &&
    line.variantId === draft.variantId &&
    line.language === draft.language &&
    line.condition === draft.condition
  )
}

function asCondition(value: unknown): CardCondition {
  return typeof value === 'string' && CONDITIONS.has(value as CardCondition) ? (value as CardCondition) : 'NM'
}

function asPhotos(value: unknown): TradePhoto[] {
  if (!Array.isArray(value)) return []
  const photos: TradePhoto[] = []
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

function asLine(value: unknown): TradeLine | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (typeof row.cardId !== 'string' || typeof row.name !== 'string') return null
  const quantity = typeof row.quantity === 'number' && row.quantity > 0 ? Math.trunc(row.quantity) : 1
  const intercambio =
    typeof row.intercambio === 'number' && Number.isFinite(row.intercambio) ? row.intercambio : null
  return {
    key: typeof row.key === 'string' && row.key ? row.key : crypto.randomUUID(),
    cardId: row.cardId,
    name: row.name,
    setName: typeof row.setName === 'string' ? row.setName : '',
    numberLabel: typeof row.numberLabel === 'string' ? row.numberLabel : '',
    localId: typeof row.localId === 'string' ? row.localId : '',
    variantId: typeof row.variantId === 'string' && row.variantId.trim() ? row.variantId : 'normal',
    variantLabel: typeof row.variantLabel === 'string' ? row.variantLabel : 'Normal',
    language: row.language === 'EN' || row.language === 'JP' ? row.language : 'ES-LATAM',
    condition: asCondition(row.condition),
    quantity,
    intercambio,
    imageUrl: typeof row.imageUrl === 'string' ? row.imageUrl : null,
    imageFallbackUrl: typeof row.imageFallbackUrl === 'string' ? row.imageFallbackUrl : null,
    binderCardId: typeof row.binderCardId === 'string' ? row.binderCardId : null,
    photos: asPhotos(row.photos),
  }
}

export type StoredTrade = {
  give: TradeLine[]
  receive: TradeLine[]
  givePercent: number
  receivePercent: number
  cashDiffMxn: number
  giveCashMxn: number
  receiveCashMxn: number
}

export function emptyStoredTrade(): StoredTrade {
  return {
    give: [],
    receive: [],
    givePercent: 100,
    receivePercent: 100,
    cashDiffMxn: 0,
    giveCashMxn: 0,
    receiveCashMxn: 0,
  }
}

function cashSides(parsed: Partial<StoredTrade>): { giveCashMxn: number; receiveCashMxn: number } {
  const hasSides = typeof parsed.giveCashMxn === 'number' || typeof parsed.receiveCashMxn === 'number'
  if (hasSides) {
    return {
      giveCashMxn: clampPositiveCash(typeof parsed.giveCashMxn === 'number' ? parsed.giveCashMxn : 0),
      receiveCashMxn: clampPositiveCash(typeof parsed.receiveCashMxn === 'number' ? parsed.receiveCashMxn : 0),
    }
  }
  const diff = clampCash(typeof parsed.cashDiffMxn === 'number' ? parsed.cashDiffMxn : 0)
  return {
    giveCashMxn: diff < 0 ? -diff : 0,
    receiveCashMxn: diff > 0 ? diff : 0,
  }
}

export function parseStoredTrade(value: unknown): StoredTrade {
  const empty = emptyStoredTrade()
  if (!value || typeof value !== 'object') return empty
  const parsed = value as Partial<StoredTrade>
  const cash = cashSides(parsed)
  return {
    give: Array.isArray(parsed.give) ? parsed.give.map(asLine).filter((line): line is TradeLine => line != null) : [],
    receive: Array.isArray(parsed.receive)
      ? parsed.receive.map(asLine).filter((line): line is TradeLine => line != null)
      : [],
    givePercent: clampPercent(typeof parsed.givePercent === 'number' ? parsed.givePercent : 100),
    receivePercent: clampPercent(typeof parsed.receivePercent === 'number' ? parsed.receivePercent : 100),
    giveCashMxn: cash.giveCashMxn,
    receiveCashMxn: cash.receiveCashMxn,
    cashDiffMxn: clampCash(cash.receiveCashMxn - cash.giveCashMxn),
  }
}

function readStored(): StoredTrade {
  try {
    const raw = safeGetItem(STORAGE_KEY)
    if (!raw) return emptyStoredTrade()
    return parseStoredTrade(JSON.parse(raw) as unknown)
  } catch {
    return emptyStoredTrade()
  }
}

function countCards(lines: TradeLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0)
}

export function TradeProvider({ children }: { children: ReactNode }) {
  const stored = useMemo(readStored, [])
  const [sides, setSides] = useState<{ give: TradeLine[]; receive: TradeLine[] }>({
    give: stored.give,
    receive: stored.receive,
  })
  const [givePercent, setGivePercent] = useState(stored.givePercent)
  const [receivePercent, setReceivePercent] = useState(stored.receivePercent)
  const [giveCashMxn, setGiveCashMxn] = useState(stored.giveCashMxn)
  const [receiveCashMxn, setReceiveCashMxn] = useState(stored.receiveCashMxn)
  const cashDiffMxn = clampCash(receiveCashMxn - giveCashMxn)
  const [pendingSide, setPendingSide] = useState<TradeSide>('give')
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    const payload: StoredTrade = {
      give: sides.give,
      receive: sides.receive,
      givePercent,
      receivePercent,
      giveCashMxn,
      receiveCashMxn,
      cashDiffMxn,
    }
    safeSetItem(STORAGE_KEY, JSON.stringify(payload))
  }, [sides, givePercent, receivePercent, giveCashMxn, receiveCashMxn, cashDiffMxn])

  const beginPick = useCallback((side: TradeSide) => {
    setPendingSide(side)
    setPicking(true)
  }, [])

  const add = useCallback((side: TradeSide, draft: TradeDraft) => {
    setPendingSide(side)
    setPicking(false)
    const quantity = draft.quantity ?? 1
    const line: Omit<TradeLine, 'key'> = {
      cardId: draft.cardId,
      name: draft.name,
      setName: draft.setName ?? '',
      numberLabel: draft.numberLabel,
      localId: draft.localId ?? '',
      variantId: draft.variantId,
      variantLabel: draft.variantLabel,
      language: draft.language,
      condition: draft.condition,
      quantity,
      intercambio: draft.intercambio,
      imageUrl: draft.imageUrl?.trim() || null,
      imageFallbackUrl: draft.imageFallbackUrl?.trim() || null,
      binderCardId: draft.binderCardId ?? null,
      photos: draft.photos ?? [],
    }
    setSides((current) => {
      const list = current[side]
      const found = list.find((item) => sameLine(item, line))
      if (found) {
        return {
          ...current,
          [side]: list.map((item) =>
            item.key === found.key
              ? {
                  ...item,
                  quantity: item.quantity + quantity,
                  imageUrl: item.imageUrl ?? line.imageUrl,
                  imageFallbackUrl: item.imageFallbackUrl ?? line.imageFallbackUrl,
                }
              : item,
          ),
        }
      }
      return { ...current, [side]: [...list, { ...line, key: crypto.randomUUID() }] }
    })
  }, [])

  const setQuantity = useCallback((side: TradeSide, key: string, quantity: number) => {
    const next = Math.max(1, Math.trunc(quantity))
    setSides((current) => ({
      ...current,
      [side]: current[side].map((line) => (line.key === key ? { ...line, quantity: next } : line)),
    }))
  }, [])

  const fillImages = useCallback((cardId: string, imageUrl: string, imageFallbackUrl: string | null) => {
    if (!imageUrl) return
    setSides((current) => {
      const patch = (lines: TradeLine[]) =>
        lines.map((line) =>
          line.cardId === cardId && (!line.imageUrl || /assets\.tcgdex\.net\/.+\/30th-c\//i.test(line.imageUrl))
            ? { ...line, imageUrl, imageFallbackUrl }
            : line,
        )
      return { give: patch(current.give), receive: patch(current.receive) }
    })
  }, [])

  const setCondition = useCallback((side: TradeSide, key: string, condition: CardCondition) => {
    setSides((current) => ({
      ...current,
      [side]: current[side].map((line) => (line.key === key ? { ...line, condition } : line)),
    }))
  }, [])

  const setVariant = useCallback((side: TradeSide, key: string, variantId: string, intercambio: number | null) => {
    setSides((current) => ({
      ...current,
      // La copia enlazada de la carpeta es de otra variante: al cambiar se suelta el enlace.
      [side]: current[side].map((line) =>
        line.key === key
          ? { ...line, variantId, variantLabel: variantLabel(variantId), intercambio, binderCardId: null }
          : line,
      ),
    }))
  }, [])

  const setPercent = useCallback((side: TradeSide, percent: number) => {
    const next = clampPercent(percent)
    if (side === 'give') setGivePercent(next)
    else setReceivePercent(next)
  }, [])

  const setCash = useCallback((side: TradeSide, mxn: number) => {
    const next = clampPositiveCash(mxn)
    if (side === 'give') setGiveCashMxn(next)
    else setReceiveCashMxn(next)
  }, [])

  const setCashDiff = useCallback((mxn: number) => {
    const next = clampCash(mxn)
    setGiveCashMxn(next < 0 ? -next : 0)
    setReceiveCashMxn(next > 0 ? next : 0)
  }, [])

  const replace = useCallback((snapshot: StoredTrade) => {
    const next = parseStoredTrade(snapshot)
    setSides({ give: next.give, receive: next.receive })
    setGivePercent(next.givePercent)
    setReceivePercent(next.receivePercent)
    setGiveCashMxn(next.giveCashMxn)
    setReceiveCashMxn(next.receiveCashMxn)
    setPicking(false)
  }, [])

  const move = useCallback((side: TradeSide, key: string) => {
    setSides((current) => {
      const line = current[side].find((item) => item.key === key)
      if (!line) return current
      const other: TradeSide = side === 'give' ? 'receive' : 'give'
      const rest = current[side].filter((item) => item.key !== key)
      const twin = current[other].find((item) => sameLine(item, line))
      const nextOther = twin
        ? current[other].map((item) =>
            item.key === twin.key ? { ...item, quantity: item.quantity + line.quantity } : item,
          )
        : [...current[other], line]
      return { ...current, [side]: rest, [other]: nextOther }
    })
  }, [])

  const remove = useCallback((side: TradeSide, key: string) => {
    setSides((current) => ({
      ...current,
      [side]: current[side].filter((line) => line.key !== key),
    }))
  }, [])

  const clear = useCallback(() => {
    setSides({ give: [], receive: [] })
    setGivePercent(100)
    setReceivePercent(100)
    setGiveCashMxn(0)
    setReceiveCashMxn(0)
    setPicking(false)
  }, [])

  const value = useMemo<TradeApi>(
    () => ({
      give: sides.give,
      receive: sides.receive,
      givePercent,
      receivePercent,
      cashDiffMxn,
      giveCashMxn,
      receiveCashMxn,
      cardCount: countCards(sides.give) + countCards(sides.receive),
      pendingSide,
      picking,
      beginPick,
      add,
      setQuantity,
      setCondition,
      setVariant,
      fillImages,
      setPercent,
      setCashDiff,
      setCash,
      replace,
      move,
      remove,
      clear,
    }),
    [
      sides,
      givePercent,
      receivePercent,
      cashDiffMxn,
      giveCashMxn,
      receiveCashMxn,
      pendingSide,
      picking,
      beginPick,
      add,
      setQuantity,
      setCondition,
      setVariant,
      fillImages,
      setPercent,
      setCashDiff,
      setCash,
      replace,
      move,
      remove,
      clear,
    ],
  )

  return <TradeContext.Provider value={value}>{children}</TradeContext.Provider>
}

export function useTrade(): TradeApi {
  const value = useContext(TradeContext)
  if (!value) throw new Error('useTrade debe usarse dentro de TradeProvider.')
  return value
}
