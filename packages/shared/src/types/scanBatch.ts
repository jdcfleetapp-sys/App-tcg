import type { CardCondition, CardLanguage } from '../pricing/priceEngine.ts'
import type { ScanRead } from '../scanner/matchScan.ts'
import type { CardHit } from './cards.ts'

export type VariantChoice = { id: string; label: string; priceMxn: number | null; tcgUsd?: number | null; cmEur?: number | null }

/** Una carta del lote del escáner. */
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
  /** `previewUrl` ya es solo la carta (recortada con su recuadro). `false`: es la foto completa. */
  photoCropped?: boolean
  /** La persona eligió la carta: una lectura que termine después no la cambia. */
  chosen?: boolean
}
