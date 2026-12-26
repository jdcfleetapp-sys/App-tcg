import { SlidersHorizontal } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

/**
 * Buscador, filtros a la vista y `Filtros`, en una sola fila desde 768 px. Los secundarios quedan detrás del botón,
 * para que las publicaciones se vean desde la primera pantalla.
 */
export function FilterBar({
  query,
  onQuery,
  placeholder,
  label,
  primary,
  count,
  children,
}: {
  query: string
  onQuery: (value: string) => void
  placeholder: string
  label: string
  /** Siempre a la vista: tienda y orden. */
  primary: ReactNode
  /** Filtros secundarios activos. */
  count: number
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  return (
    <div className="rounded-2xl border border-line bg-surface p-2.5 sm:p-3">
      <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
        <input
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={placeholder}
          aria-label={label}
          className="h-10 min-w-0 flex-1 rounded-full border border-line bg-raised px-4 text-sm text-paper placeholder:text-muted"
        />
        <div className="order-3 flex w-full gap-2 *:min-w-0 *:flex-1 md:order-none md:w-auto md:shrink-0 md:*:flex-none">{primary}</div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
          className={`inline-flex h-10 shrink-0 touch-manipulation items-center gap-2 rounded-full border px-4 text-sm transition-colors ${
            open || count > 0 ? 'border-accent-text text-accent-text' : 'border-line text-paper hover:border-muted'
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
      </div>
      <div id={panelId} className={`${open ? 'flex' : 'hidden'} mt-2.5 flex-wrap items-center gap-2 border-t border-line pt-2.5`}>
        {children}
      </div>
    </div>
  )
}
