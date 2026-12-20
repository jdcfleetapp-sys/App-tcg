import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { selectActiveBinder, useActiveBinder } from '../../context/activeBinder'

export function ActiveBinderBar({ placement = 'page' }: { placement?: 'page' | 'sheet' }) {
  const { session, binders, active, bindersReady } = useActiveBinder()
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
      {bindersReady && binders.length === 0 ? (
        <p className="mt-1 font-mono text-[11px] text-muted">Principal se crea al agregar la primera carta.</p>
      ) : null}
      {error ? <p className="mt-1 font-mono text-[11px] text-alert">{error}</p> : null}
    </div>
  )
}

export function CompactFolderSelect() {
  const { session, binders, active, bindersReady } = useActiveBinder()
  const [error, setError] = useState<string | null>(null)
  if (!session) return null
  const label = active?.name || 'Principal'

  return (
    <label className="relative inline-flex min-h-9 max-w-[9.5rem] shrink-0 items-center sm:max-w-[12rem]">
      <span className="sr-only">Carpeta activa</span>
      <span className="pointer-events-none flex min-w-0 items-center gap-1 rounded-full border border-line bg-subtle px-2.5 py-1.5 text-xs text-paper">
        <span className="text-muted">Carpeta:</span>
        <span className="min-w-0 truncate font-medium">{label}</span>
        <ChevronDown size={13} className="shrink-0 text-muted" aria-hidden="true" />
      </span>
      <select
        aria-label="Carpeta activa"
        value={active?.id ?? ''}
        disabled={!bindersReady || binders.length === 0}
        onChange={(event) => {
          void selectActiveBinder(event.target.value).catch((reason: unknown) => {
            setError(reason instanceof Error ? reason.message : 'No pude cambiar la carpeta.')
          })
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {binders.length === 0 ? <option value="">Principal</option> : null}
        {binders.map((binder) => (
          <option key={binder.id} value={binder.id}>
            {binder.name}
          </option>
        ))}
      </select>
      {error ? <span className="sr-only">{error}</span> : null}
    </label>
  )
}
