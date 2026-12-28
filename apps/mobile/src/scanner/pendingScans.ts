import { formatMxn } from '../../../../packages/shared/src/pricing/currency.ts'
import { batchCounts, batchTotal, type ScanItem } from '../../../../packages/shared/src/scanner/scanBatch.ts'
import type { ScanJobsView } from '../../../../packages/shared/src/scanner/scanJobs.ts'
import { plural } from '../../../../packages/shared/src/text/plural.ts'

export type PendingPill = {
  /** `Analizando hoja…`, `Analizando 2 hojas…`; con cartas en el lote, corto: `Analizando 2`. Vacío si no hay nada en curso. */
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
  if (cards > 0 && total > 0) parts.push(money(total))
  const progress = cards > 0 && jobs.pending > 0 ? (jobs.pending === 1 ? 'Analizando…' : `Analizando ${jobs.pending}`) : jobs.label
  return { progress, batch: parts.join(' · '), busy: jobs.pending > 0 }
}
