import { formatMxn } from '../../../../packages/shared/src/pricing/currency.ts'
import { batchCounts, batchTotal, readyToAdd, type ScanItem } from '../../../../packages/shared/src/scanner/scanBatch.ts'
import type { ScanJobsView } from '../../../../packages/shared/src/scanner/scanJobs.ts'
import { plural } from '../../../../packages/shared/src/text/plural.ts'

export type PendingPill = {
  /** `Analizando hoja…`, `Analizando 2 cartas…`. Vacío si no hay nada en curso. */
  progress: string
  /** `3 cartas · MX$ 1,250`, en la moneda elegida; vacío si el lote no tiene cartas. */
  batch: string
  /** Hay fotos que todavía no entregan sus cartas. */
  busy: boolean
}

/** La píldora de abajo del escáner: lo que se está analizando y lo que ya está en el lote. */
export function pendingPill(jobs: ScanJobsView, items: ScanItem[], money: (mxn: number) => string = formatMxn): PendingPill {
  const { cards } = batchCounts(items)
  const total = batchTotal(items)
  const parts = cards > 0 ? [plural(cards, 'carta')] : []
  // El símbolo y la cifra nunca se parten en dos líneas.
  if (cards > 0 && total > 0) parts.push(money(total).replace(/ /g, '\u00a0'))
  return { progress: jobs.label, batch: parts.join(' · '), busy: jobs.pending > 0 }
}

/** La línea de `Revisar lote`: `16 cartas (2 páginas) · 8 por revisar · Toca una carta para editar`. Vacía sin cartas listas. */
export function reviewSummary(items: ScanItem[]): string {
  const ready = items.filter(readyToAdd)
  const cards = ready.reduce((sum, item) => sum + item.quantity, 0)
  if (cards === 0) return ''
  const pages = ready.every((item) => item.fromPage) ? new Set(ready.map((item) => item.scanGroupId ?? item.id)).size : 0
  const doubtful = ready.filter((item) => item.confidence === 'review').length
  const count = pages > 1 ? `${plural(cards, 'carta')} (${plural(pages, 'página')})` : plural(cards, 'carta')
  return [count, doubtful > 0 ? `${doubtful} por revisar` : '', 'Toca una carta para editar'].filter(Boolean).join(' · ')
}
