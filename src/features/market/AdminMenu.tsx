import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useDismiss } from '../../lib/useDismiss'

/** Herramientas del radar, fuera de los filtros de compra. Solo se muestra a administradores. */
export function AdminMenu({ items }: { items: { label: string; disabled?: boolean; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const root = useDismiss<HTMLDivElement>(open, () => setOpen(false))
  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex min-h-9 touch-manipulation items-center gap-1 rounded-full border border-line bg-raised px-3 text-sm text-muted transition-colors hover:text-paper"
      >
        Admin
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open ? (
        <div role="menu" aria-label="Admin" className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
              className="flex min-h-10 w-full touch-manipulation items-center rounded-lg px-3 text-left text-sm text-paper hover:bg-subtle disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
