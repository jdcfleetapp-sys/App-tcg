export type ScanJobKind = 'card' | 'page'
export type ScanJobsView = {
  /** Fotos en curso que la persona espera ver en su lote. */
  pending: number
  /** Texto para la pantalla, o vacío si no hay nada en curso. */
  label: string
  /** Hojas que siguen en el teléfono, también las que se deshicieron a medio análisis. */
  pages: number
}

/**
 * Las fotos en curso, de la cámara y de Galería por igual: desde que se elige o se dispara hasta que sus cartas
 * están en el lote ya identificadas, o hasta que falla. No depende de si el lote ya tenía cartas.
 */
export function createScanJobs(onChange: (view: ScanJobsView) => void) {
  const jobs = new Map<string, { kind: ScanJobKind; hidden: boolean }>()
  const view = (): ScanJobsView => {
    const waiting = [...jobs.values()].filter((job) => !job.hidden)
    return { pending: waiting.length, label: labelOf(waiting.map((job) => job.kind)), pages: [...jobs.values()].filter((job) => job.kind === 'page').length }
  }
  const notify = () => onChange(view())
  return {
    view,
    /** Sigue `work` hasta que termina, bien o mal. */
    async track<T>(id: string, kind: ScanJobKind, work: () => Promise<T>): Promise<T> {
      jobs.set(id, { kind, hidden: false })
      notify()
      try {
        return await work()
      } finally {
        jobs.delete(id)
        notify()
      }
    },
    /** La persona quitó esa foto del lote: ya no espera nada de ella. */
    dismiss(id: string) {
      const job = jobs.get(id)
      if (!job || job.hidden) return
      job.hidden = true
      notify()
    },
  }
}

export const NO_JOBS: ScanJobsView = { pending: 0, label: '', pages: 0 }

function labelOf(kinds: ScanJobKind[]): string {
  if (kinds.length === 0) return ''
  const pages = kinds.filter((kind) => kind === 'page').length
  if (kinds.length === 1) return pages ? 'Analizando hoja…' : 'Analizando carta…'
  return `Analizando ${kinds.length} ${pages === kinds.length ? 'hojas' : pages === 0 ? 'cartas' : 'fotos'}…`
}
