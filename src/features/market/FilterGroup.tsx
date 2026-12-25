import { SlidersHorizontal } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

/**
 * Filtros secundarios. En móvil quedan detrás de `Filtros`, para que las tarjetas se vean sin deslizar; desde 640 px
 * se muestran en la misma fila que la búsqueda, como si este componente no existiera.
 */
export function FilterGroup({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className={`inline-flex h-10 shrink-0 touch-manipulation items-center gap-2 rounded-full border px-4 text-sm transition-colors sm:hidden ${
          open || count > 0 ? 'border-accent-text text-accent-text' : 'border-line text-paper'
        }`}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        Filtros
        {count > 0 ? (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-lime px-1 text-xs font-semibold text-accent-fg tabular-nums">
            <span aria-hidden="true">{count}</span>
            <span className="sr-only">{count === 1 ? '1 activo' : `${count} activos`}</span>
          </span>
        ) : null}
      </button>
      <div
        id={panelId}
        className={`${open ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-3 sm:contents`}
      >
        {children}
      </div>
    </>
  )
}
