import { calculateCardPrices, type CardCondition, type CardLanguage } from '../../engine/priceEngine'
import type { FxRates } from '../../services/fx'
import { parsePaid } from '../binders/paidPrice'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import type { CardHit } from '../../services/tcgdex'
import type { ScanRead } from './matchScan'

const BATCH_KEY = 'app-tcg.scanBatch.v1'
const BATCH_TTL_MS = 30 * 60 * 1000

export type VariantChoice = { id: string; label: string; priceMxn: number | null; tcgUsd?: number | null; cmEur?: number | null }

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
  rarity?: string
  /** Cuánto pagó por copia, tal como lo escribe. */
  paid?: string
  /** El costo es el precio de hoy: sigue a la variante, el idioma y la condición hasta que lo edite. */
  paidToday?: boolean
  /** Las cartas de un mismo disparo, para deshacerlo completo. Solo vive en este dispositivo. */
  scanGroupId?: string
  fromPage?: boolean
  /** La persona eligió la carta: una lectura que termine después no la cambia. */
  chosen?: boolean
}

/**
 * Lo que muestra la píldora del lote. Las dos cifras salen de las mismas cartas, así que nunca hay más avisos
 * que cartas: una ilegible cuenta en ambas y varios motivos en una carta son un solo aviso.
 */
export function batchCounts(items: ScanItem[]): { cards: number; alerts: number } {
  const unique = [...new Map(items.map((item) => [item.id, item])).values()].filter((item) => item.status !== 'reading')
  return {
    cards: unique.reduce((sum, item) => sum + (readyToAdd(item) ? Math.max(1, item.quantity) : 1), 0),
    alerts: unique.filter((item) => !readyToAdd(item) || item.confidence === 'review').length,
  }
}

/**
 * La carta que la persona eligió, de las alternativas o del buscador. Queda confirmada y conserva su foto, su
 * condición, su cantidad y su lugar en el lote. El precio anterior se quita: era de otra carta.
 */
export function chooseCard(item: ScanItem, hit: CardHit, fallback: CardLanguage): ScanItem {
  return {
    ...item,
    selectedId: hit.id,
    candidates: item.candidates.some((candidate) => candidate.id === hit.id) ? item.candidates : [hit, ...item.candidates],
    language: languageForCard(hit.id, item.language, fallback),
    confidence: 'high',
    chosen: true,
    status: 'ready',
    message: '',
    priceMxn: null,
    variant: 'normal',
    variants: [{ id: 'normal', label: 'Normal', priceMxn: null }],
    rarity: undefined,
  }
}

/** Las cartas de una página ocupan el lugar de su foto: con dos hojas en curso, el lote sigue en orden. */
export function replaceWithCards(items: ScanItem[], pageId: string, cards: ScanItem[]): ScanItem[] {
  return items.flatMap((item) => (item.id === pageId ? cards : [item]))
}

/** Valor de lo que se va a guardar. */
export function batchTotal(items: ScanItem[]): number {
  return items.filter(readyToAdd).reduce((sum, item) => sum + (item.priceMxn ?? 0) * item.quantity, 0)
}

/**
 * Aviso de «Revisar lote». Cuenta las mismas copias que el botón de guardar y solo las tomas que siguen en el lote.
 * Vacío mientras no haya cartas listas.
 */
export function batchNotice(items: ScanItem[]): string {
  const ready = items.filter(readyToAdd)
  const cards = ready.reduce((sum, item) => sum + item.quantity, 0)
  if (cards < 1) return ''
  const shots = new Set(ready.map((item) => item.scanGroupId ?? item.id)).size
  const fromPages = ready.every((item) => item.fromPage)
  if (shots === 1) {
    if (cards === 1) return 'Encontré 1 carta. Revísala antes de guardar.'
    return `Encontré ${cards} cartas. ${fromPages ? 'Compáralas con tu página' : 'Revísalas'} antes de guardar.`
  }
  const lot = `Lote con ${cards} cartas (${shots} ${fromPages ? 'páginas' : 'tomas'})`
  const doubtful = ready.filter((item) => item.confidence === 'review').length
  if (doubtful === 0) return `${lot}. Revísalas antes de guardar.`
  return `${lot}, ${doubtful} por revisar. ${doubtful === 1 ? 'Compruébala' : 'Compruébalas'} antes de guardar.`
}

/** Qué se pierde al salir del escáner; null si no hay nada y se puede salir directo. */
export function leaveWarning(items: ScanItem[], pending = 0): string | null {
  if (items.length === 0 && pending === 0) return null
  const { cards } = batchCounts(items)
  if (cards === 0) return 'Se descartan las fotos que se están analizando.'
  return cards === 1 ? 'Se descarta la carta escaneada que no has guardado.' : `Se descartan las ${cards} cartas escaneadas que no has guardado.`
}

/** El último disparo que sigue en el lote. */
export function lastScanGroup(items: ScanItem[]): { id: string; fromPage: boolean } | null {
  const last = [...items].reverse().find((item) => item.scanGroupId)
  return last?.scanGroupId ? { id: last.scanGroupId, fromPage: last.fromPage === true } : null
}

export function withoutScanGroup(items: ScanItem[], groupId: string): ScanItem[] {
  return items.filter((item) => item.scanGroupId !== groupId)
}

/**
 * Lecturas de una misma foto. El idioma de la mayoría completa solo los dudosos: uno leído con claridad y
 * una carta japonesa no cambian. Una lectura repetida queda por revisar: puede ser otra copia, o una carta
 * tapada por el brillo que copió los datos de la vecina.
 */
export function settlePage(reads: ScanRead[]): ScanRead[] {
  const votes = reads.filter((read) => !read.languageUnsure && (read.language === 'ES-LATAM' || read.language === 'EN'))
  const spanish = votes.filter((read) => read.language === 'ES-LATAM').length
  const winner = Math.max(spanish, votes.length - spanish)
  const majority = winner >= 2 && winner * 4 >= votes.length * 3 ? (spanish === winner ? 'ES-LATAM' : 'EN') : null
  const seen = new Set<string>()
  return reads.map((read) => {
    const key = read.number ? [read.name.toLowerCase(), read.number, read.totalInSet, read.setCode].join('|') : ''
    const repeated = key !== '' && seen.has(key)
    if (key) seen.add(key)
    const doubtful = read.language == null || (read.languageUnsure === true && read.language !== 'JP')
    return {
      ...read,
      language: majority && doubtful && !read.nameJa ? majority : read.language,
      unsure: read.unsure || repeated,
      repeated,
    }
  })
}

/** Precio de hoy de esa copia, con su condición. Es el mismo que muestra la carpeta después de guardarla. */
export function todayPrice(item: ScanItem, fx: Pick<FxRates, 'usdToMxn' | 'eurToMxn'>): number | null {
  const variant = item.variants.find((option) => option.id === item.variant)
  if (!item.selectedId || !variant || (variant.tcgUsd == null && variant.cmEur == null)) return null
  return calculateCardPrices({
    tcgUsd: variant.tcgUsd ?? null,
    cmEur: variant.cmEur ?? null,
    usdToMxn: fx.usdToMxn,
    eurToMxn: fx.eurToMxn,
    rarity: item.rarity ?? '',
    condition: item.condition,
    language: item.language,
  }).intercambio
}

/** Lo que muestra el campo «Cuánto pagaste» de esa carta. */
export function paidText(item: ScanItem, fx: Pick<FxRates, 'usdToMxn' | 'eurToMxn'>): string {
  if (item.paidToday) return String(todayPrice(item, fx) ?? '')
  return item.paid ?? ''
}

export function paidOf(item: ScanItem, fx: Pick<FxRates, 'usdToMxn' | 'eurToMxn'>): number | null | 'invalid' {
  return parsePaid(paidText(item, fx))
}

/** Pone el precio de hoy a todo el lote. Respeta los costos que ya se escribieron a mano. */
export function applyTodayPrice(items: ScanItem[], fx: Pick<FxRates, 'usdToMxn' | 'eurToMxn'>): ScanItem[] {
  return items.map((item) => (readyToAdd(item) && !item.paid?.trim() && todayPrice(item, fx) != null ? { ...item, paidToday: true } : item))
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
