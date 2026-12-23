import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { selectActiveBinder, useActiveBinder } from '../../context/activeBinder'

export function ActiveBinderBar({ placement = 'page' }: { placement?: 'page' | 'sheet' }) {
  const { session, binders, active, bindersReady, bindersFailed } = useActiveBinder()
  const [error, setError] = useState<string | null>(null)
  const position = placement === 'page' ? 'sticky top-16 z-10' : ''

  if (!session) return null

  return (
    <div className={`${position} border-b border-line bg-ink py-2`}>
      <div className="flex items-center gap-2">
        <span className="shrink-0 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Agregando a:</span>
        <select
          aria-label="Carpeta activa"
          value={active?.id ?? ''}
          disabled={!bindersReady || binders.length === 0}
          onChange={(event) => {
            void selectActiveBinder(event.target.value).catch((reason: unknown) => {
              setError(reason instanceof Error ? reason.message : 'No pude cambiar la carpeta.')
            })
          }}
          className="min-w-0 flex-1 truncate border border-line bg-ink px-2 py-1 font-display text-lg tracking-wide text-paper uppercase"
        >
          {binders.length === 0 ? <option value="">Principal</option> : null}
          {binders.map((binder) => (
            <option key={binder.id} value={binder.id}>
              {binder.name}
            </option>
          ))}
        </select>
      </div>
      {bindersReady && !bindersFailed && binders.length === 0 ? (
        <p className="mt-1 font-mono text-[11px] text-muted">Principal se crea al agregar la primera carta.</p>
      ) : null}
      {error ? <p className="mt-1 font-mono text-[11px] text-alert">{error}</p> : null}
    </div>
  )
}

export function CompactFolderSelect() {
  const { session, binders, active, bindersReady } = useActiveBinder()
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const label = active?.name || 'Principal'

  useEffect(() => {
    if (!open) return
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!session) return null

  return (
    <div ref={rootRef} className="relative inline-flex min-h-9 max-w-[10.5rem] shrink-0 items-center sm:max-w-[16rem] lg:max-w-[22rem]">
      <button
        type="button"
        aria-label="Carpeta activa"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={!bindersReady || binders.length === 0}
        title={label}
        onClick={() => setOpen((current) => !current)}
        className="flex min-w-0 items-center gap-1 rounded-full border border-line bg-subtle px-2.5 py-1.5 text-xs text-paper disabled:opacity-50"
      >
        <span className="hidden text-muted sm:inline">Carpeta:</span>
        <span className="min-w-0 truncate font-medium">{label}</span>
        <ChevronDown size={13} className="shrink-0 text-muted" aria-hidden="true" />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-label="Carpeta activa"
          className="absolute top-[calc(100%+0.35rem)] right-0 z-30 max-h-64 max-w-[calc(100vw-2rem)] min-w-[12rem] overflow-y-auto rounded-xl border border-line bg-surface py-1 shadow-[0_12px_32px_rgba(0,0,0,0.18)]"
        >
          {(binders.length === 0 ? [{ id: '', name: 'Principal' }] : binders).map((binder) => {
            const selected = (active?.id ?? '') === binder.id
            return (
              <li key={binder.id || 'principal'}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  title={binder.name}
                  onClick={() => {
                    setOpen(false)
                    if (!binder.id) return
                    void selectActiveBinder(binder.id).catch((reason: unknown) => {
                      setError(reason instanceof Error ? reason.message : 'No pude cambiar la carpeta.')
                    })
                  }}
                  className={`block w-full truncate px-3 py-2 text-left text-sm ${
                    selected ? 'bg-lime font-semibold text-accent-fg' : 'text-paper hover:bg-subtle-hover'
                  }`}
                >
                  {binder.name}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
      {error ? <span className="sr-only">{error}</span> : null}
    </div>
  )
}
