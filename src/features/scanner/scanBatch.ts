import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import type { CardHit } from '../../services/tcgdex'
import type { ScanRead } from './matchScan'

const BATCH_KEY = 'app-tcg.scanBatch.v1'
const BATCH_TTL_MS = 30 * 60 * 1000

export type VariantChoice = { id: string; label: string; priceMxn: number | null }

export type ScanItem = {
  id: string
  status: 'reading' | 'ready' | 'error'
  /** Foto en memoria; vacía si el lote se recuperó después de iniciar sesión. */
  previewUrl: string
  message: string
  read: ScanRead | null
  candidates: CardHit[]
  selectedId: string | null
  confidence: 'high' | 'review'
  priceMxn: number | null
  variants: VariantChoice[]
  language: CardLanguage
  condition: CardCondition
  variant: string
  quantity: number
}

export function readyToAdd(item: ScanItem): boolean {
  return item.status === 'ready' && item.selectedId != null
}

/** Una carta japonesa siempre es JP. Al pasar de una japonesa a una occidental, el idioma JP ya no aplica. */
export function languageForCard(cardId: string, current: CardLanguage, fallback: CardLanguage): CardLanguage {
  if (isJapaneseCardId(cardId)) return 'JP'
  if (current !== 'JP') return current
  return fallback === 'JP' ? 'EN' : fallback
}

/**
 * Guarda el lote carta por carta y avisa en cuanto cada una queda guardada, para sacarla del lote.
 * Si una falla se detiene ahí: al reintentar solo quedan las que faltan.
 */
export async function saveScanItems(
  items: ScanItem[],
  save: (item: ScanItem) => Promise<unknown>,
  onSaved: (item: ScanItem) => void,
): Promise<void> {
  for (const item of items) {
    await save(item)
    onSaved(item)
  }
}

/** Copia de las cartas ya leídas, para no perderlas si hay que salir a iniciar sesión. */
export function rememberScanBatch(items: ScanItem[]): void {
  const ready = items.filter(readyToAdd).map((item) => ({ ...item, previewUrl: '' }))
  try {
    if (ready.length > 0) sessionStorage.setItem(BATCH_KEY, JSON.stringify({ at: Date.now(), items: ready }))
    else sessionStorage.removeItem(BATCH_KEY)
  } catch {
    // Sin almacenamiento el lote solo vive en memoria.
  }
}

export function recallScanBatch(): ScanItem[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(BATCH_KEY) ?? 'null') as { at?: unknown; items?: unknown } | null
    if (typeof saved?.at !== 'number' || Date.now() - saved.at > BATCH_TTL_MS || !Array.isArray(saved.items)) return []
    return saved.items as ScanItem[]
  } catch {
    return []
  }
}

export function forgetScanBatch(): void {
  rememberScanBatch([])
}
